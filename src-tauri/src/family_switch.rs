//! Open a Family product selected by its fixed catalog ID.
//!
//! The web layer may pass only a target catalog id — never a URL, pid or
//! arbitrary argv. macOS opens the selected bundle using Launch Services, as
//! the native KiraBridge header does. Elsewhere the command spawns the fixed
//! ``~/.local/bin/kirabridge`` broker *without* a shell, and maps the broker's
//! JSON result to the small outcome vocabulary the shared appbar expects.
//!
//! CLI ABI (ThreadDesk product board 8b7f304ee839 / 9801fc91d30b):
//!   exit 0  => {"success":true,"active_product":TARGET,"actual_outer_bounds":{...},"visible_family_windows":1}
//!   exit!=0 => {"success":false,"error":{"code","message"},"execution_outcome_unknown":bool}
//! A missing broker is reported honestly — never faked as "connected".

#[cfg(any(not(target_os = "macos"), test))]
use std::io::Read;
#[cfg(any(not(target_os = "macos"), test))]
use std::process::{Child, Command, Stdio};
use std::sync::{
    atomic::{AtomicU8, Ordering},
    mpsc,
};
use std::time::Duration;
#[cfg(any(not(target_os = "macos"), test))]
use std::time::Instant;

const CATALOG: [(&str, &str, &str); 6] = [
    ("kirabridge", "de.netzwerkpunkt.kirabridge", "/Applications/KiraBridge.app"),
    ("threaddesk", "de.netzwerkpunkt.threaddesk.tauri", "/Applications/ThreadDesk.app"),
    ("4allpass", "de.netzwerkpunkt.fourallpass", "/Applications/4AllPass.app"),
    ("tollgate", "de.netzwerkpunkt.tollgate", "/Applications/TollGate.app"),
    ("agent-authority", "de.agentauthority.observer", "/Applications/Agent Authority.app"),
    ("kiros", "de.netzwerkpunkt.kiros", "/Applications/KirOS.app"),
];

fn bundle_identifier(target: &str) -> Option<&'static str> {
    CATALOG
        .iter()
        .find(|(id, _, _)| *id == target)
        .map(|(_, bundle, _)| *bundle)
}

#[cfg(any(target_os = "macos", test))]
fn installation_path(bundle: &str) -> Option<&'static str> {
    CATALOG.iter().find(|(_, id, _)| *id == bundle).map(|(_, _, path)| *path)
}

const BROKER_TIMEOUT: Duration = Duration::from_secs(30);
#[cfg(any(not(target_os = "macos"), test))]
const MAX_OUTPUT: usize = 64 * 1024;
// 0: idle, 1: running, 2: unknown. Process-wide, survives header remounts.
static SWITCH_STATE: AtomicU8 = AtomicU8::new(0);

#[cfg(any(not(target_os = "macos"), test))]
fn has_outer_bounds(value: Option<&serde_json::Value>) -> bool {
    value.is_some_and(|v| {
        ["x", "y", "width", "height"].iter().all(|key| {
            v.get(*key)
                .and_then(|n| n.as_f64())
                .is_some_and(|n| n.is_finite() && (!matches!(*key, "width" | "height") || n > 0.0))
        })
    })
}

#[cfg(any(not(target_os = "macos"), test))]
fn map_outcome(status_success: bool, stdout: &[u8], target: &str) -> &'static str {
    let Ok(value) = serde_json::from_slice::<serde_json::Value>(stdout) else {
        return "uncertain";
    };
    // Unknown overrides even exit 0 and an apparently successful receipt.
    let unknown = value.get("execution_outcome_unknown");
    if unknown.is_some() && unknown.and_then(|v| v.as_bool()) != Some(false) {
        return "uncertain";
    }
    if !status_success {
        if value.get("success").and_then(|v| v.as_bool()) != Some(false)
            || unknown.and_then(|v| v.as_bool()) != Some(false)
        {
            return "uncertain";
        }
        return match value.pointer("/error/code").and_then(|v| v.as_str()) {
            Some("family_target_invalid") => "missing",
            Some("macos_permission_denied") => "permission-required",
            Some("family_source_not_frontmost") => "bring-to-front",
            _ => "failed",
        };
    }
    // The success ABI carries no error. Contradictory receipts are unknown,
    // even when the exit status and every success field appear valid.
    if value.get("error").is_some_and(|error| !error.is_null()) {
        return "uncertain";
    }
    if value.get("success").and_then(|v| v.as_bool()) == Some(true)
        && value.get("active_product").and_then(|v| v.as_str()) == Some(target)
        && value.get("visible_family_windows").and_then(|v| v.as_i64()) == Some(1)
        && has_outer_bounds(value.get("actual_outer_bounds"))
    {
        "focused"
    } else {
        "uncertain"
    }
}

#[cfg(any(not(target_os = "macos"), test))]
fn retire(mut child: Child) {
    // Signal only our child. Cleanup does not undo side effects or permit retry.
    let _ = child.kill();
    std::thread::spawn(move || {
        let _ = child.wait();
    });
}

#[cfg(any(not(target_os = "macos"), test))]
fn run_broker(mut command: Command, target: &str, timeout: Duration) -> Result<String, String> {
    let deadline = Instant::now() + timeout;
    let mut child = match command
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
    {
        Ok(child) => child,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok("missing".into()),
        Err(error) => return Err(format!("broker spawn failed: {error}")),
    };
    let Some(stdout) = child.stdout.take() else {
        retire(child);
        return Ok("uncertain".into());
    };
    let (send, receive) = mpsc::sync_channel(1);
    std::thread::spawn(move || {
        let mut bytes = Vec::new();
        let result = stdout.take((MAX_OUTPUT + 1) as u64).read_to_end(&mut bytes);
        let _ = send.send(result.map(|_| bytes));
    });
    let status = loop {
        if Instant::now() >= deadline {
            retire(child);
            return Ok("uncertain".into());
        }
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => std::thread::sleep(
                Duration::from_millis(10).min(deadline.saturating_duration_since(Instant::now())),
            ),
            Err(_) => {
                retire(child);
                return Ok("uncertain".into());
            }
        }
    };
    // Descendants may retain stdout after exit. EOF shares the same deadline.
    match receive.recv_timeout(deadline.saturating_duration_since(Instant::now())) {
        Ok(Ok(bytes)) if bytes.len() <= MAX_OUTPUT => {
            Ok(map_outcome(status.success(), &bytes, target).into())
        }
        _ => Ok("uncertain".into()),
    }
}

fn begin(state: &AtomicU8) -> bool {
    state
        .compare_exchange(0, 1, Ordering::SeqCst, Ordering::SeqCst)
        .is_ok()
}

fn finish(state: &AtomicU8, result: &Result<String, String>) {
    state.store(
        if matches!(result, Ok(outcome) if outcome == "uncertain") {
            2
        } else {
            0
        },
        Ordering::SeqCst,
    );
}

#[cfg(target_os = "macos")]
fn open_macos_product(bundle: &'static str, report: mpsc::SyncSender<&'static str>) {
    use block2::RcBlock;
    use objc2_app_kit::{
        NSApplicationActivationPolicy, NSRunningApplication, NSWorkspace,
        NSWorkspaceOpenConfiguration,
    };
    use objc2_foundation::{NSBundle, NSError, NSString, NSURL};

    let workspace = NSWorkspace::sharedWorkspace();
    let identifier = NSString::from_str(bundle);
    // A copy in Downloads or a backup may have the same identifier.
    // Never let Launch Services choose the target by identifier alone.
    let Some(path) = installation_path(bundle) else {
        let _ = report.send("missing");
        return;
    };
    let expected = std::path::Path::new(path);
    if expected.canonicalize().as_deref().ok() != Some(expected) {
        let _ = report.send("missing");
        return;
    }
    let installed = NSURL::fileURLWithPath(&NSString::from_str(path));
    let instances = NSRunningApplication::runningApplicationsWithBundleIdentifier(&identifier);
    let active_bundles: Vec<_> = instances
        .iter()
        .filter(|app| {
            !app.isTerminated() && app.activationPolicy() == NSApplicationActivationPolicy::Regular
        })
        .filter_map(|app| app.bundleURL())
        .collect();
    let url = match active_bundles.as_slice() {
        [] => Some(installed),
        [url] if url.URLByStandardizingPath().as_deref() == Some(&*installed) => Some(installed),
        _ => {
            let _ = report.send("ambiguous");
            return;
        }
    };
    let Some(url) = url.and_then(|url| url.URLByStandardizingPath()) else {
        let _ = report.send("missing");
        return;
    };
    if NSBundle::bundleWithURL(&url)
        .and_then(|bundle| bundle.bundleIdentifier())
        .as_deref()
        != Some(&*identifier)
    {
        let _ = report.send("missing");
        return;
    }

    let config = NSWorkspaceOpenConfiguration::new();
    config.setActivates(true);
    config.setCreatesNewApplicationInstance(false);
    let expected_url = url.clone();
    let receipt = RcBlock::new(move |app: *mut NSRunningApplication, error: *mut NSError| {
        // AppKit owns both parameters for the duration of this callback.
        let app = unsafe { app.as_ref() };
        let outcome = match app {
            Some(app)
                if error.is_null()
                    && !app.isTerminated()
                    && app.bundleIdentifier().as_deref() == Some(&*identifier)
                    && app
                        .bundleURL()
                        .and_then(|url| url.URLByStandardizingPath())
                        .as_deref()
                        == Some(&*expected_url) =>
            {
                "focused"
            }
            None if !error.is_null() => "failed",
            _ => "uncertain",
        };
        let _ = report.try_send(outcome);
    });
    workspace.openApplicationAtURL_configuration_completionHandler(&url, &config, Some(&receipt));
}

#[tauri::command]
pub async fn family_switch(app: tauri::AppHandle, target: String) -> Result<String, String> {
    let bundle = bundle_identifier(&target).ok_or_else(|| "unknown Family product".to_string())?;
    #[cfg(target_os = "macos")]
    {
        if !begin(&SWITCH_STATE) {
            return Ok("uncertain".into());
        }
        let (send, receive) = mpsc::sync_channel(1);
        if let Err(error) = app.run_on_main_thread(move || {
            use objc2_app_kit::{NSRunningApplication, NSWorkspace};

            let source = NSRunningApplication::currentApplication();
            let frontmost = NSWorkspace::sharedWorkspace().frontmostApplication();
            if frontmost
                .as_deref()
                .map(NSRunningApplication::processIdentifier)
                != Some(source.processIdentifier())
            {
                let _ = send.send("bring-to-front");
                return;
            }
            open_macos_product(bundle, send);
        }) {
            let result = Err(error.to_string());
            finish(&SWITCH_STATE, &result);
            return result;
        }
        return tauri::async_runtime::spawn_blocking(move || {
            let result = Ok(receive
                .recv_timeout(BROKER_TIMEOUT)
                .unwrap_or("uncertain")
                .into());
            finish(&SWITCH_STATE, &result);
            result
        })
        .await
        .unwrap_or_else(|_| {
            SWITCH_STATE.store(2, Ordering::SeqCst);
            Ok("uncertain".into())
        });
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (app, bundle);
        switch_via_broker(target).await
    }
}

#[cfg(not(target_os = "macos"))]
async fn switch_via_broker(target: String) -> Result<String, String> {
    let home = std::env::var("HOME").map_err(|_| "no home directory".to_string())?;
    if !begin(&SWITCH_STATE) {
        return Ok("uncertain".into());
    }
    // Yield IPC immediately. Dropping its future does not cancel the worker.
    let result = tauri::async_runtime::spawn_blocking(move || {
        let mut command = Command::new(format!("{home}/.local/bin/kirabridge"));
        command.args([
            "--principal",
            "local",
            "family",
            "switch",
            &target,
            "--source-pid",
            &std::process::id().to_string(),
        ]);
        let result = run_broker(command, &target, BROKER_TIMEOUT);
        finish(&SWITCH_STATE, &result);
        result
    })
    .await;
    match result {
        Ok(result) => result,
        Err(_) => {
            SWITCH_STATE.store(2, Ordering::SeqCst);
            Ok("uncertain".into())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};

    fn receipt() -> Value {
        json!({"success":true,"active_product":"kirabridge","actual_outer_bounds":{"x":-100,"y":0,"width":800,"height":600},"visible_family_windows":1})
    }
    fn mapped(value: Value, exit_ok: bool) -> &'static str {
        map_outcome(exit_ok, &serde_json::to_vec(&value).unwrap(), "kirabridge")
    }
    #[test]
    fn catalog_has_the_five_products_and_kiros() {
        assert_eq!(bundle_identifier("kiros"), Some("de.netzwerkpunkt.kiros"));
        assert_eq!(CATALOG.len(), 6);
    }
    #[test]
    fn only_fixed_application_paths_can_be_opened() {
        for (_, bundle, path) in CATALOG {
            assert_eq!(installation_path(bundle), Some(path));
            assert_eq!(std::path::Path::new(path).parent(), Some(std::path::Path::new("/Applications")));
            assert!(path.ends_with(".app"));
        }
        assert_eq!(installation_path("de.netzwerkpunkt.kirabridge"), Some("/Applications/KiraBridge.app"));
        assert_eq!(installation_path("/tmp/KiraBridge.app"), None);
    }
    #[test]
    fn rejects_unknown_catalog_id() {
        for target in ["evil", ""] {
            assert_eq!(bundle_identifier(target), None);
        }
    }
    #[test]
    fn requires_complete_strict_success_receipt() {
        assert_eq!(mapped(receipt(), true), "focused");
        for (key, value) in [
            ("success", json!(1)),
            ("success", json!("true")),
            ("active_product", json!("threaddesk")),
            ("visible_family_windows", json!(1.0)),
            ("visible_family_windows", json!(true)),
            ("visible_family_windows", json!(2)),
            ("execution_outcome_unknown", json!(true)),
            ("execution_outcome_unknown", json!(0)),
        ] {
            let mut out = receipt();
            out[key] = value;
            assert_eq!(mapped(out, true), "uncertain", "{key}");
        }
        assert_eq!(mapped(receipt(), false), "uncertain");
        for key in [
            "success",
            "active_product",
            "visible_family_windows",
            "actual_outer_bounds",
        ] {
            let mut out = receipt();
            out.as_object_mut().unwrap().remove(key);
            assert_eq!(mapped(out, true), "uncertain", "missing {key}");
        }
        for key in ["x", "y", "width", "height"] {
            for value in [json!(null), json!("1"), json!(true)] {
                let mut out = receipt();
                out["actual_outer_bounds"][key] = value;
                assert_eq!(mapped(out, true), "uncertain");
            }
        }
        for key in ["width", "height"] {
            for value in [0, -1] {
                let mut out = receipt();
                out["actual_outer_bounds"][key] = json!(value);
                assert_eq!(mapped(out, true), "uncertain");
            }
        }
        for bytes in [
            b"not json".as_slice(),
            br#"{"success":true,"actual_outer_bounds":{"x":1e999}}"#,
        ] {
            assert_eq!(map_outcome(true, bytes, "kirabridge"), "uncertain");
        }
    }
    #[test]
    fn failure_must_explicitly_have_known_outcome() {
        assert_eq!(
            mapped(
                json!({"success":false,"execution_outcome_unknown":false}),
                false
            ),
            "failed"
        );
        for out in [
            json!({"success":false}),
            json!({"success":false,"execution_outcome_unknown":true}),
            json!({"success":false,"execution_outcome_unknown":0}),
        ] {
            assert_eq!(mapped(out, false), "uncertain");
        }
    }

    #[test]
    fn known_preflight_errors_are_actionable_and_unknown_still_blocks_retry() {
        for (code, expected) in [
            ("family_target_invalid", "missing"),
            ("macos_permission_denied", "permission-required"),
            ("family_source_not_frontmost", "bring-to-front"),
        ] {
            let mut out = json!({
                "success": false, "error": {"code": code}, "execution_outcome_unknown": false
            });
            assert_eq!(mapped(out.clone(), false), expected);
            out["execution_outcome_unknown"] = json!(true);
            assert_eq!(mapped(out, false), "uncertain");
        }
    }

    #[test]
    fn rejects_success_with_non_null_error() {
        for error in [
            json!({"code":"IO", "message":"fixture error"}),
            json!("error"),
            json!(false),
            json!(0),
            json!([]),
        ] {
            let mut out = receipt();
            out["error"] = error;
            assert_eq!(mapped(out, true), "uncertain");
        }
        let mut out = receipt();
        out["error"] = Value::Null;
        assert_eq!(mapped(out, true), "focused");
        assert_eq!(mapped(receipt(), true), "focused");
    }
    #[test]
    fn unknown_and_inflight_block_reentry() {
        let state = AtomicU8::new(0);
        assert!(begin(&state));
        assert!(!begin(&state));
        finish(&state, &Ok("focused".into()));
        assert!(begin(&state));
        finish(&state, &Ok("uncertain".into()));
        assert!(!begin(&state));
        assert_eq!(state.load(Ordering::SeqCst), 2);
    }
    #[cfg(unix)]
    fn fixture(script: &str) -> Command {
        let mut cmd = Command::new("/bin/sh");
        cmd.args(["-c", script]);
        cmd
    }
    #[test]
    #[cfg(unix)]
    fn bounded_wait_yields_runtime_and_blocks_late_result() {
        let start = Instant::now();
        let state = AtomicU8::new(0);
        assert!(begin(&state));
        let worker = tauri::async_runtime::spawn_blocking(|| {
            run_broker(
                fixture("sleep 0.3; printf '{}'"),
                "kirabridge",
                Duration::from_millis(60),
            )
        });
        let heartbeat = tauri::async_runtime::spawn(async { 42 });
        assert_eq!(tauri::async_runtime::block_on(heartbeat).unwrap(), 42);
        let result = tauri::async_runtime::block_on(worker).unwrap();
        assert_eq!(result.as_deref(), Ok("uncertain"));
        assert!(start.elapsed() < Duration::from_millis(250));
        finish(&state, &result);
        assert!(!begin(&state));
        std::thread::sleep(Duration::from_millis(350));
        assert!(!begin(&state));
    }
    #[test]
    #[cfg(unix)]
    fn capped_output_and_descendant_pipe_are_uncertain() {
        for script in ["head -c 70000 /dev/zero", "sleep 0.3 & printf '{}'"] {
            let start = Instant::now();
            assert_eq!(
                run_broker(fixture(script), "kirabridge", Duration::from_millis(60)).as_deref(),
                Ok("uncertain")
            );
            assert!(start.elapsed() < Duration::from_millis(250));
        }
    }

    #[test]
    #[cfg(unix)]
    fn actual_process_requires_receipt_and_zero_exit() {
        let body = receipt().to_string();
        for (exit, expected) in [(0, "focused"), (1, "uncertain")] {
            let script = format!("printf '%s' '{body}'; exit {exit}");
            assert_eq!(
                run_broker(fixture(&script), "kirabridge", Duration::from_secs(2)).as_deref(),
                Ok(expected)
            );
        }
    }
}

// Fixed local continuation, with no user or vault data and no app activation.
fn chapter_marker(op: &str, product: &str, next: &str) -> Option<String> {
    use std::io::Read;
    let base = std::path::PathBuf::from(std::env::var_os("HOME")?)
        .join("Library/Application Support/KirasShowbox");
    match op {
        "read" => {
            let mut token = String::new();
            std::fs::File::open(base.join(product))
                .ok()?
                .take(37)
                .read_to_string(&mut token)
                .ok()?;
            (!token.is_empty()
                && token.len() <= 36
                && token.bytes().all(|c| c.is_ascii_hexdigit() || c == b'-'))
            .then_some(token)
        }
        "complete" => {
            std::fs::create_dir_all(&base).ok()?;
            let stamp = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .ok()?
                .as_nanos();
            let temp = base.join(format!(".{product}-{stamp}"));
            let mut file = std::fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&temp)
                .ok()?;
            std::io::Write::write_all(&mut file, stamp.to_string().as_bytes()).ok()?;
            std::fs::rename(temp, base.join(next)).ok()?;
            None
        }
        _ => None,
    }
}

#[tauri::command]
pub fn story_chapter(op: String) -> Option<String> {
    chapter_marker(&op, "4allpass", "agent-authority")
}
