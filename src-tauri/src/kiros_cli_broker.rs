//! Separate owner-reviewed CLI main-window handoff. No legacy broker, caller URL or key export.
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::process::{Child, ChildStdout, Command, Stdio};
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc, Mutex,
};
use std::time::{Duration, Instant};
use zeroize::Zeroizing;
const GATE: &str = include_str!("../../protected_executor/kiros_cli_gate.py");
const TTL: Duration = Duration::from_secs(120);
static NEXT: AtomicU64 = AtomicU64::new(1);
static WAIT: Mutex<Option<Offer>> = Mutex::new(None);
struct Offer {
    child: Child,
    reader: BufReader<ChildStdout>,
    account: String,
    id: u64,
    started: Instant,
    deadline: Option<u64>,
    request: Value,
    binding: String,
}
impl Drop for Offer {
    fn drop(&mut self) {
        let _ = self.child.stdin.take();
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}
fn account_ok(s: &str) -> bool {
    s.strip_prefix("4allpass:").is_some_and(|x| {
        x.len() == 64
            && x.bytes()
                .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
    })
}
fn request_id_ok(s: &str) -> bool {
    s.len() == 32 && s.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}
fn payload(request: &Value) -> Option<Value> {
    let paid = request["model"] == "deepseek/deepseek-v4.1-flash";
    let version = if paid { "kiros-cli-flash-v2" } else { "kiros-cli-owner-v1" };
    if request.as_object()?.len() != 4 || request["version"] != version
        || !request_id_ok(request["id"].as_str()?) { return None; }
    let model = request["model"].as_str()?;
    if !paid && !matches!(model, "nvidia/nemotron-3-ultra-550b-a55b:free" | "particle-ai/particle-1:free") { return None; }
    let prompt = request["prompt"].as_str()?;
    if prompt.trim().is_empty() || prompt.len() > 4096
        || prompt.chars().any(|c| c < ' ' && c != '\n' && c != '\t') { return None; }
    if paid {
        return Some(json!({"model":model,"messages":[{"role":"user","content":prompt}],
            "max_tokens":128,"reasoning":{"enabled":false},"provider":{"allow_fallbacks":false,
            "max_price":{"prompt":0.05,"completion":0.24,"request":0}}}));
    }
    Some(json!({"model":model,"messages":[{"role":"user","content":prompt}],
        "max_tokens":128,"provider":{"allow_fallbacks":false,
        "max_price":{"prompt":0,"completion":0,"request":0}}}))
}
impl Offer {
    fn expired(&self) -> bool {
        self.started.elapsed() >= TTL || self.deadline.is_some_and(|t| {
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
                .map_or(true, |v| v.as_secs() >= t)
        })
    }
    fn send(&mut self, v: Value) -> Option<()> {
        let dst = self.child.stdin.as_mut()?;
        writeln!(dst, "{v}").ok()?;
        dst.flush().ok()
    }
    fn recv(&mut self) -> Option<Value> {
        let mut s = String::new();
        (&mut self.reader).take(16384).read_line(&mut s).ok()?;
        if !s.ends_with('\n') {
            return None;
        }
        serde_json::from_str(&s).ok()
    }
}
fn start(account: String, request_id: String, worker: bool) -> Option<Value> {
    if !cfg!(target_os = "macos") || !account_ok(&account) || !request_id_ok(&request_id) {
        return None;
    }
    let home = std::env::home_dir()?;
    let root = home.join(".local/share/kiros/cli-gate");
    if root.canonicalize().ok()? != root {
        return None;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        let meta = root.metadata().ok()?;
        if meta.uid() != unsafe { libc::geteuid() } || meta.mode() & 0o077 != 0 {
            return None;
        }
    }
    let mut command = if worker {
        let mut cmd = Command::new(crate::process::bundled_core()?);
        cmd.arg("--kirabridge-worker-review");
        cmd
    } else {
        let mut cmd = Command::new(root.join("venv/bin/python"));
        cmd.args(["-I", "-B", "-c", GATE]);
        cmd
    };
    let mut child = command
        .env_clear()
        .env("HOME", &home)
        .env("PATH", "/usr/bin:/bin")
        .current_dir(&root)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let id = NEXT.fetch_add(1, Ordering::Relaxed);
    let mut offer = Offer {
        reader: BufReader::new(child.stdout.take()?),
        child,
        account,
        id,
        started: Instant::now(),
        deadline: None,
        request: Value::Null,
        binding: String::new(),
    };
    offer.send(json!({"account":offer.account, "request_id":request_id}))?;
    let reply = offer.recv()?;
    if reply["state"] != "ready" { return None; }
    if worker {
        offer.deadline = Some(reply["worker"]["expires"].as_u64()?);
        if offer.expired() { return None; }
    } else if !reply["worker"].is_null() {
        return None;
    }
    let request = reply["request"].clone();
    if request["id"] != request_id || payload(&request).is_none() {
        return None;
    }
    let binding = reply["binding"].as_str()?;
    if binding.len() != 64 || !binding.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    offer.request = request.clone();
    offer.binding = binding.to_string();
    offer.started = Instant::now();
    let mut slot = WAIT.lock().ok()?;
    if slot.is_some() {
        return None;
    }
    *slot = Some(offer);
    std::thread::spawn(move || {
        std::thread::sleep(TTL);
        if let Ok(mut slot) = WAIT.lock() {
            if slot.as_ref().is_some_and(|o| o.id == id) {
                slot.take();
            }
        }
    });
    let mut result = json!({"offer":id.to_string(),"request":request});
    if worker { result["worker"] = reply["worker"].clone(); }
    Some(result)
}
fn reply(r: &Value, g: &Value, key: &str, model: &str) -> Option<Value> {
    let id = r["id"].as_str()?;
    if !valid_id(id) || g["id"] != id || r["model"] != model || g["model"] != model {
        return None;
    }
    let answer = r["choices"][0]["message"]["content"].as_str()?;
    if answer.is_empty() || answer.len() > 4096 || answer.contains("sk-")
        || answer.contains(key) || answer.chars().any(|c| c.is_control() && c != '\n' && c != '\t') {
        return None;
    }
    let cost = r["usage"]["cost"].as_f64()?;
    if !cost.is_finite() || cost < 0.0 || g["total_cost"].as_f64()? != cost {
        return None;
    }
    Some(json!({"id":id,"model":model,"resolved":model,"generation":id,
        "cost":cost,"total_cost":cost,"answer":answer}))
}
fn valid_id(id: &str) -> bool {
    id.starts_with("gen-")
        && (5..=100).contains(&id.len())
        && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
}
// Key limits and account credits are independent. Never interpret a missing
// balance as spendable money. Free calls require neither a paid cap nor credit.
fn funded(credits: &Value, key: &Value) -> bool {
    const RESERVATION_USD: f64 = 0.0005;
    let Some(total) = credits["total_credits"].as_f64() else { return false; };
    let Some(used) = credits["total_usage"].as_f64() else { return false; };
    if !total.is_finite() || !used.is_finite() || used < 0.0 || total - used < RESERVATION_USD {
        return false;
    }
    match (key.get("limit"), key.get("limit_remaining")) {
        (Some(Value::Null), Some(Value::Null)) => true,
        (Some(limit), Some(remaining)) => {
            limit.as_f64().is_some_and(|v| v.is_finite() && v >= RESERVATION_USD)
                && remaining.as_f64().is_some_and(|v| v.is_finite() && v >= RESERVATION_USD)
        }
        _ => false,
    }
}

fn balance_check(agent: &ureq::Agent, auth: &str) -> Option<()> {
    let get = |endpoint: &str| -> Option<Value> {
        let response = agent.get(endpoint).set("Authorization", auth).call().ok()?;
        if response.status() != 200 { return None; }
        let mut reply: Value = serde_json::from_reader(response.into_reader().take(65536)).ok()?;
        Some(reply.get_mut("data")?.take())
    };
    let key = get("https://openrouter.ai/api/v1/key")?;
    let credits = get("https://openrouter.ai/api/v1/credits")?;
    funded(&credits, &key).then_some(())
}

fn finish(id: u64, account: String, key: Zeroizing<String>) -> Option<String> {
    let mut offer = {
        let mut slot = WAIT.lock().ok()?;
        let o = slot.as_ref()?;
        if o.id != id || o.account != account || o.expired() {
            return None;
        }
        slot.take()?
    };
    if !key.starts_with("sk-or-")
        || !(20..=512).contains(&key.len())
        || !key
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
    {
        return None;
    }
    let tls = Arc::new(native_tls::TlsConnector::new().ok()?);
    let agent = ureq::AgentBuilder::new()
        .redirects(0)
        .timeout(Duration::from_secs(28))
        .tls_connector(tls)
        .build();
    let auth = Zeroizing::new(format!("Bearer {}", key.as_str()));
    let expected = payload(&offer.request)?;
    // Never submit the selected vault key if it appears inside the requested prompt.
    if offer.request["prompt"].as_str()?.contains(key.as_str()) {
        return None;
    }
    let model = offer.request["model"].as_str()?.to_string();
    let request_id = offer.request["id"].as_str()?.to_string();
    if model == "deepseek/deepseek-v4.1-flash" {
        balance_check(&agent, &auth)?;
        if offer.expired() { return None; }
    }
    offer.send(json!({"confirm":offer.binding}))?;
    if offer.recv()? != json!({"dispatch":expected}) || offer.expired() {
        return None;
    }
    let response = agent
        .post("https://openrouter.ai/api/v1/chat/completions")
        .set("Authorization", &auth)
        .set("Content-Type", "application/json")
        .send_string(&expected.to_string())
        .ok()?;
    if response.status() != 200 {
        return None;
    }
    let r: Value = serde_json::from_reader(response.into_reader().take(65536)).ok()?;
    let generation = r["id"].as_str()?;
    if !valid_id(generation) {
        return None;
    }
    for delay in [2, 4, 8] {
        std::thread::sleep(Duration::from_secs(delay));
        if let Ok(resp) = agent
            .get(&format!(
                "https://openrouter.ai/api/v1/generation?id={generation}"
            ))
            .set("Authorization", &auth)
            .call()
        {
            if resp.status() != 200 {
                continue;
            }
            let g: Value = serde_json::from_reader(resp.into_reader().take(65536)).ok()?;
            if !g["data"]["total_cost"].is_number() {
                continue;
            }
            offer.send(reply(&r, &g["data"], &key, &model)?)?;
            return (offer.recv()? == json!({"state":"settled","request_id":request_id})).then(|| "settled".into());
        }
    }
    None
}
// This entry point exists only on the native, in-process path.
#[cfg(ap4_native)]
pub(crate) fn worker_offer(account: String, request_id: String) -> Option<Value> {
    start(account, request_id, true)
}

#[tauri::command]
pub async fn kiros_cli_offer(window: crate::OwnerWindow, account: String, request_id: String) -> Result<Value, ()> {
    if window.label() != "main" {
        return Err(());
    }
    tauri::async_runtime::spawn_blocking(move || start(account, request_id, false))
        .await
        .map_err(|_| ())?
        .ok_or(())
}
#[tauri::command]
pub async fn kiros_cli_finish(
    window: crate::OwnerWindow,
    id: String,
    account: String,
    key: String,
) -> Result<String, ()> {
    let secret = Zeroizing::new(key);
    if window.label() != "main" {
        return Err(());
    }
    tauri::async_runtime::spawn_blocking(move || finish(id.parse().ok()?, account, secret))
        .await
        .map_err(|_| ())?
        .ok_or(())
}

#[tauri::command]
pub async fn kiros_cli_cancel(
    window: crate::OwnerWindow,
    account: String,
    id: String,
) -> Result<(), ()> {
    if window.label() != "main" {
        return Err(());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let parsed = id.parse::<u64>().map_err(|_| ())?;
        let mut slot = WAIT.lock().map_err(|_| ())?;
        if slot.as_ref().is_some_and(|o| o.id == parsed && o.account == account) {
            slot.take();
        }
        Ok(())
    }).await.map_err(|_| ())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn paid_requires_both_account_credit_and_key_capacity() {
        let credits = json!({"total_credits": 2, "total_usage": 1.99});
        let unlimited = json!({"limit":null,"limit_remaining":null});
        assert!(funded(&credits, &unlimited));
        assert!(funded(&credits, &json!({"limit":1,"limit_remaining":0.0005})));
        assert!(!funded(&credits, &json!({"limit":1,"limit_remaining":0.0001})));
        assert!(!funded(&credits, &json!({})));
        assert!(!funded(&json!({"total_credits":2,"total_usage":2}), &unlimited));
        assert!(!funded(&json!({"total_credits":2,"total_usage":-1}), &unlimited));
        assert!(!funded(&json!({}), &unlimited));
    }

    #[test]
    fn protected_request_and_response_are_exact() {
        let model = "particle-ai/particle-1:free";
        let request = json!({"id":"a".repeat(32),"version":"kiros-cli-owner-v1",
            "model":model,"prompt":"hello"});
        let body = payload(&request).unwrap();
        assert_eq!(body["provider"]["allow_fallbacks"], false);
        assert_eq!(body["provider"]["max_price"]["completion"], 0);
        let mut extra = request.clone();
        extra["tools"] = json!(true);
        assert!(payload(&extra).is_none());
        let mut other = request.clone();
        other["model"] = json!("deepseek/deepseek-v4.1-flash");
        assert!(payload(&other).is_none());
        other["version"] = json!("kiros-cli-flash-v2");
        let flash = payload(&other).unwrap();
        assert_eq!(flash["provider"]["max_price"]["completion"], 0.24);
        assert_eq!(flash["provider"]["allow_fallbacks"], false);
        assert_eq!(flash["reasoning"]["enabled"], false);
        let mut provider = json!({"id":"gen-test","model":model,
            "choices":[{"message":{"content":"OK"}}],"usage":{"cost":0.0}});
        let gen = json!({"id":"gen-test","model":model,"total_cost":0.0});
        assert!(reply(&provider, &gen, "FIXTURE", model).is_some());
        provider["choices"][0]["message"]["content"] = json!("FIXTURE");
        assert!(reply(&provider, &gen, "FIXTURE", model).is_none());
    }
}
