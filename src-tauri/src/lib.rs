#[cfg(all(any(target_os = "macos", target_os = "linux"), not(any(feature = "native-normal-journey-probe", feature = "native-acl-probe"))))]
mod family_owner;
use std::{sync::Mutex, time::Duration};

use tauri::{Manager, RunEvent, WindowEvent};

#[cfg(ap4_native)]
mod native_desk;
#[cfg(ap4_native)]
type OwnerWindow=tauri::Window;
#[cfg(not(ap4_native))]
type OwnerWindow=tauri::WebviewWindow;
mod browser_passwords;
mod browsers;
mod core_bind;
mod family_switch;
#[cfg(target_os = "macos")]
mod magnet;
#[cfg(not(target_os = "macos"))]
mod magnet {
    // Keep the command contract stable without touching the macOS shared frame.
    #[tauri::command]
    pub fn magnet_state() -> Result<bool, String> {
        Err("magnet_unavailable".into())
    }

    #[tauri::command]
    pub fn magnet_toggle() -> Result<bool, String> {
        Err("magnet_unavailable".into())
    }
}
mod firefox_logins;
mod loopback;
mod process;
mod process_inspect;
#[cfg(not(ap4_native))]
mod prompts;
mod provider_key_check;
mod opencode_import;
mod kiros_broker;
mod kiros_cli_broker;
mod provider_key_create;
mod secret_fs;
mod sidecar_http;
mod sidecar_target;
#[cfg(not(ap4_native))]
mod sleep;
mod tollgate_link;
mod tray;
#[cfg(all(
    target_os = "macos",
    not(any(feature = "native-acl-probe", feature = "native-normal-journey-probe"))
))]
#[cfg(not(ap4_native))]
mod work_downloads;

use loopback::{prepare_loopback_core, wait_our_core};
use process::{kill_core, spawn_core, CoreProcess};
#[cfg(not(ap4_native))]
use prompts::{deny_closed_prompt, PromptState};
#[cfg(not(ap4_native))]
use sleep::watch_desktop_lock;
use tray::show_main;

include!("command_contract.rs");

#[cfg(not(ap4_native))]
macro_rules! command_handler {
    ($($module:ident::$command:ident),* $(,)?) => {
        tauri::generate_handler![$($module::$command),*]
    };
}

#[cfg(not(ap4_native))]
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
    // Refuse to claim the instance or open data from a mounted DMG or backup.
    #[cfg(all(target_os = "macos", not(debug_assertions), not(feature = "native-normal-journey-probe")))]
    {
        let expected = std::path::Path::new("/Applications/4AllPass.app/Contents/MacOS/fourallpass");
        if std::env::current_exe().ok().as_deref() != Some(expected)
            || expected.canonicalize().ok().as_deref() != Some(expected)
        {
            eprintln!("Start the installed /Applications/4AllPass.app");
            std::process::exit(1);
        }
    }
    #[cfg(feature = "native-normal-journey-probe")]
    native_normal_journey_probe::assert_initialized();
    #[cfg(ap4_native)]
    let mut context = tauri::generate_context!(assets = native_desk::NoWebAssets);
    #[cfg(not(ap4_native))]
    #[allow(unused_mut)]
    let mut context = tauri::generate_context!();
    #[cfg(all(target_os = "macos", not(feature = "native-normal-journey-probe")))]
    if let Some(window) = context
        .config_mut()
        .app
        .windows
        .iter_mut()
        .find(|window| window.label == "main")
    {
        window.create = false;
    }
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--hidden"]),
        ))
        .manage(CoreProcess(Mutex::new(None)));
    #[cfg(not(ap4_native))]
    let app = app.manage(PromptState(Mutex::new(None))).invoke_handler(app_command_handler());
    let app = app
        .setup(|app| {
            #[cfg(all(any(target_os = "macos", target_os = "linux"), not(any(feature = "native-normal-journey-probe", feature = "native-acl-probe"))))]
            let owner = {
                let folder = app.path().data_dir()?.join("KiraBridge Family/4AllPass");
                let Some(owner) = family_owner::claim(&folder)? else {
                    std::process::exit(0);
                };
                owner
            };
            if start_hidden() {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.hide();
                }
            }
            if let Err(msg) = prepare_loopback_core() {
                eprintln!("{msg}");
                std::process::exit(1);
            }
            let mut child = spawn_core()?;
            if let Err(error) = process::pair_child(&mut child) {
                let _ = child.kill();
                let _ = child.wait();
                return Err(error.into());
            }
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
            #[cfg(all(target_os = "macos", not(feature = "native-normal-journey-probe")))]
            #[cfg(not(ap4_native))]
            work_downloads::create_main(app, start_hidden())?;
            #[cfg(ap4_native)]
            native_desk::create(app,start_hidden())?;
            if !start_hidden() {
                #[cfg(feature = "native-normal-journey-probe")]
                native_normal_journey_probe::attach(app, child_pid)?;
                show_main(&app.handle());
            }
            // UI stays on the bundled frontendDist. Never navigate the webview
            // to the sidecar origin — that would grant Tauri IPC to whoever
            // holds port 8788.
            tray::install(app)?;
            #[cfg(all(any(target_os = "macos", target_os = "linux"), not(any(feature = "native-normal-journey-probe", feature = "native-acl-probe"))))]
            {
                let handle = app.handle().clone();
                owner.listen(move || show_main(&handle))?;
            }
            #[cfg(not(ap4_native))]
            watch_desktop_lock(app.handle().clone());
            // Magnet mode: shared family window frame (work plan 7bb627e45ec3, design d08b73529010).
            #[cfg(target_os = "macos")]
            {
                let magnet = magnet::host::manage(
                    app.handle(),
                    magnet::Store::standard(&app.path().home_dir().map_err(|err| err.to_string())?),
                    "4AllPass",
                );
                #[cfg(ap4_native)]
                let main = app.get_window("main");
                #[cfg(not(ap4_native))]
                let main = app.get_webview_window("main");
                if let Some(window) = main {
                    magnet.start(window);
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            #[cfg(target_os = "macos")]
            if let WindowEvent::Moved(_) | WindowEvent::Resized(_) = event {
                if window.label() == "main" {
                    if let Some(magnet) = window.app_handle().try_state::<std::sync::Arc<magnet::host::Magnet>>() {
                        magnet.moved();
                    }
                }
            }
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                if window.label() == "main" {
                    #[cfg(ap4_native)]
                    {
                        extern "C" { fn ap4_native_lock(); }
                        // Dispatch a fixed notification to the mounted desk on the main queue.
                        unsafe { ap4_native_lock() };
                    }
                    #[cfg(not(ap4_native))]
                    prompts::emit_desktop_lock(window.app_handle());
                }
                let _ = window.hide();
                #[cfg(not(ap4_native))]
                if window.label() == "access-prompt" {
                    deny_closed_prompt(window.app_handle());
                }
            }
        })
        .build(context)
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
