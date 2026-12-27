use std::{sync::Mutex, time::Duration};

use tauri::{Manager, RunEvent, WindowEvent};

mod browser_passwords;
mod browsers;
mod core_bind;
mod family_switch;
mod magnet;
mod firefox_logins;
mod loopback;
mod process;
mod process_inspect;
mod prompts;
mod provider_key_check;
mod opencode_import;
mod kiros_broker;
mod provider_key_create;
mod secret_fs;
mod sidecar_http;
mod sidecar_target;
mod sleep;
mod tollgate_link;
mod tray;

use loopback::{prepare_loopback_core, wait_our_core};
use process::{kill_core, spawn_core, CoreProcess};
use prompts::{deny_closed_prompt, PromptState};
use sleep::watch_desktop_lock;
use tray::show_main;

include!("command_contract.rs");

macro_rules! command_handler {
    ($($module:ident::$command:ident),* $(,)?) => {
        tauri::generate_handler![$($module::$command),*]
    };
}

fn app_command_handler() -> impl Fn(tauri::ipc::Invoke) -> bool + Send + Sync + 'static {
    #[cfg(not(feature = "native-normal-journey-probe"))]
    return app_commands!(command_handler);
    #[cfg(feature = "native-normal-journey-probe")]
    {
        let handler: fn(tauri::ipc::Invoke) -> bool = app_commands!(command_handler);
        move |invoke| {
            if !native_normal_journey_probe::record_command(invoke.message.command()) {
                invoke.resolver.reject("command excluded from private normal journey");
                return true;
            }
            handler(invoke)
        }
    }
}

#[cfg(all(feature = "native-acl-probe", feature = "native-normal-journey-probe"))]
compile_error!("native probes must be built separately");
#[cfg(feature = "native-normal-journey-probe")]
mod native_normal_journey_probe;
#[cfg(feature = "native-normal-journey-probe")]
pub use native_normal_journey_probe::run as run_native_normal_journey_probe;

#[cfg(feature = "native-acl-probe")]
mod native_acl_probe;
#[cfg(feature = "native-network-probe")]
mod native_network_probe;
#[cfg(test)]
mod test_http_fixture;
#[cfg(feature = "native-acl-probe")]
pub use native_acl_probe::run as run_native_acl_probe;

fn start_hidden() -> bool {
    std::env::args().any(|arg| arg == "--hidden")
}

#[cfg(feature = "native-acl-probe")]
pub fn run() {
    panic!("native-acl-probe is test-only; use fourallpass-acl-probe");
}

#[cfg(not(feature = "native-acl-probe"))]
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(feature = "native-normal-journey-probe")]
    native_normal_journey_probe::assert_initialized();
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--hidden"]),
        ))
        .manage(CoreProcess(Mutex::new(None)))
        .manage(PromptState(Mutex::new(None)))
        .invoke_handler(app_command_handler())
        .setup(|app| {
            if start_hidden() {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.hide();
                }
            }
            if let Err(msg) = prepare_loopback_core() {
                eprintln!("{msg}");
                std::process::exit(1);
            }
            let child = spawn_core()?;
            let child_pid = child.id();
            *app.state::<CoreProcess>()
                .0
                .lock()
                .map_err(|err| err.to_string())? = Some(child);
            if let Err(msg) = wait_our_core(child_pid, Duration::from_secs(45)) {
                eprintln!("{msg}");
                kill_core(&app.handle());
                std::process::exit(1);
            }
            if !start_hidden() {
                #[cfg(feature = "native-normal-journey-probe")]
                native_normal_journey_probe::attach(app, child_pid)?;
                show_main(&app.handle());
            }
            // UI stays on the bundled frontendDist. Never navigate the webview
            // to the sidecar origin — that would grant Tauri IPC to whoever
            // holds port 8788.
            tray::install(app)?;
            watch_desktop_lock(app.handle().clone());
            // Magnet mode: shared family window frame (work plan 7bb627e45ec3, design d08b73529010).
            let magnet = magnet::host::manage(
                app.handle(),
                magnet::Store::standard(&app.path().home_dir().map_err(|err| err.to_string())?),
                "4AllPass",
            );
            if let Some(window) = app.get_webview_window("main") {
                magnet.start(window);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::Moved(_) | WindowEvent::Resized(_) = event {
                if window.label() == "main" {
                    if let Some(magnet) = window.app_handle().try_state::<std::sync::Arc<magnet::host::Magnet>>() {
                        magnet.moved();
                    }
                }
            }
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
                if window.label() == "access-prompt" {
                    deny_closed_prompt(window.app_handle());
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building 4AllPass");

    app.run(|app, event| match event {
        #[cfg(target_os = "macos")]
        RunEvent::Reopen { .. } => show_main(app),
        RunEvent::Ready => {
            if !start_hidden() {
                show_main(app);
            }
        }
        RunEvent::Exit => kill_core(app),
        _ => {}
    });
}
