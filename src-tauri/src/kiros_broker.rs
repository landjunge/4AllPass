//! Dedicated main-window handoff. No legacy broker, caller URL or key export.
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::process::{Child, ChildStdout, Command, Stdio};
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc, Mutex,
};
use std::time::{Duration, Instant};
use zeroize::Zeroizing;
const GATE: &str = include_str!("../../protected_executor/kiros_gate.py");
const MODEL: &str = "deepseek/deepseek-v4.1-flash";
const TTL: Duration = Duration::from_secs(12);
static NEXT: AtomicU64 = AtomicU64::new(1);
static WAIT: Mutex<Option<Offer>> = Mutex::new(None);
struct Offer {
    child: Child,
    reader: BufReader<ChildStdout>,
    account: String,
    id: u64,
    started: Instant,
    difference: bool,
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
fn payload(difference: bool) -> Value {
    let verdict = if difference {
        "Preise weichen ab."
    } else {
        "Preise stimmen überein."
    };
    let prompt=format!("TollGate-Katalogvergleich. {verdict} Antworte in einem deutschen Satz mit der nächsten Prüfung. Keine Änderung.");
    json!({"model":MODEL,"messages":[{"role":"user","content":prompt}],"max_tokens":128,"reasoning":{"enabled":false},"provider":{"allow_fallbacks":false,"max_price":{"prompt":0.05,"completion":0.24,"request":0}}})
}
impl Offer {
    fn send(&mut self, v: Value) -> Option<()> {
        let dst = self.child.stdin.as_mut()?;
        writeln!(dst, "{v}").ok()?;
        dst.flush().ok()
    }
    fn recv(&mut self) -> Option<Value> {
        let mut s = String::new();
        (&mut self.reader).take(8192).read_line(&mut s).ok()?;
        if !s.ends_with('\n') {
            return None;
        }
        serde_json::from_str(&s).ok()
    }
}
fn start(account: String) -> Option<String> {
    if !cfg!(target_os = "macos") || !account_ok(&account) {
        return None;
    }
    let home = std::env::home_dir()?;
    let root = home.join(".local/share/kiros/housekeeper-gate");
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
    let mut child = Command::new(root.join("venv/bin/python"))
        .env_clear()
        .env("HOME", &home)
        .env("PATH", "/usr/bin:/bin")
        .current_dir(&root)
        .args(["-I", "-B", "-c", GATE])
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
        difference: false,
    };
    offer.send(json!({"account":offer.account}))?;
    let reply = offer.recv()?;
    match reply["state"].as_str()? {
        "idle" => return Some("idle".into()),
        "done" => return Some("done".into()),
        "ready" => offer.difference = reply["difference"].as_bool()?,
        _ => return None,
    }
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
    Some(id.to_string())
}
fn reply(r: &Value, g: &Value, key: &str) -> Option<Value> {
    let id = r["id"].as_str()?;
    if !valid_id(id) || g["id"] != id || r["model"] != MODEL {
        return None;
    }
    let answer = r["choices"][0]["message"]["content"].as_str()?;
    if answer.is_empty()
        || answer.len() > 1024
        || answer.chars().any(|c| c.is_control())
        || answer.contains("sk-")
        || answer.contains(key)
    {
        return None;
    }
    let resolved = g["model"].as_str()?;
    let suffix = resolved.strip_prefix(MODEL)?;
    if !suffix.is_empty()
        && !(suffix.len() == 9
            && suffix.starts_with('-')
            && suffix[1..].bytes().all(|x| x.is_ascii_digit()))
    {
        return None;
    }
    let usage = &r["usage"];
    let cost = usage["cost"].as_f64()?;
    if cost <= 0.0 || g["total_cost"].as_f64()? != cost {
        return None;
    }
    Some(
        json!({"id":id,"model":MODEL,"answer":answer,"input":usage["prompt_tokens"].as_u64()?,"output":usage["completion_tokens"].as_u64()?,"cost":cost,"generation":id,"resolved":resolved,"total_cost":cost}),
    )
}
fn valid_id(id: &str) -> bool {
    id.starts_with("gen-")
        && (5..=100).contains(&id.len())
        && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
}
fn finish(id: u64, account: String, key: Zeroizing<String>) -> Option<String> {
    let mut offer = {
        let mut slot = WAIT.lock().ok()?;
        let o = slot.as_ref()?;
        if o.id != id || o.account != account || o.started.elapsed() >= TTL {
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
    let expected = payload(offer.difference);
    offer.send(json!({"confirm":true}))?;
    if offer.recv()? != json!({"dispatch":expected}) || offer.started.elapsed() >= TTL {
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
            offer.send(reply(&r, &g["data"], &key)?)?;
            return (offer.recv()? == json!({"state":"settled"})).then(|| "settled".into());
        }
    }
    None
}
#[tauri::command]
pub async fn kiros_offer(window: tauri::WebviewWindow, account: String) -> Result<String, ()> {
    if window.label() != "main" {
        return Err(());
    }
    tauri::async_runtime::spawn_blocking(move || start(account))
        .await
        .map_err(|_| ())?
        .ok_or(())
}
#[tauri::command]
pub async fn kiros_finish(
    window: tauri::WebviewWindow,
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
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn no_unknown_values_leave_the_vault() {
        let mut r = json!({"id":"gen-test","model":MODEL,"choices":[{"message":{"content":"OK"}}],"usage":{"cost":0.00001,"prompt_tokens":15,"completion_tokens":1},"secret":"PRIVATE"});
        let g = json!({"id":"gen-test","model":MODEL,"total_cost":0.00001});
        assert!(!reply(&r, &g, "PRIVATE")
            .unwrap()
            .to_string()
            .contains("PRIVATE"));
        r["choices"][0]["message"]["content"] = json!("PRIVATE");
        assert!(reply(&r, &g, "PRIVATE").is_none());
        assert!(!valid_id("gen-../x"));
        assert_ne!(payload(false), payload(true));
        assert!(!account_ok("4allpass:short"));
    }
}

#[cfg(all(test, target_os = "macos"))]
#[test]
#[ignore = "Explicit owner fixture only. Does not read an API key, confirm or reserve."]
fn live_owner_offer() {
    let account = std::env::var("KIROS_TEST_REFERENCE").expect("account reference");
    let id = start(account).expect("authorized pending job");
    let mut slot = WAIT.lock().unwrap();
    let job = slot.take().expect("pending");
    assert_eq!(job.id.to_string(), id);
    assert!(job.started.elapsed() < TTL);
}
