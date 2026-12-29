//! Local call boundary for the macOS SwiftUI desk. No webview, URL command
//! handler, generic Tauri invoke or externally addressable endpoint.
use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    collections::HashMap,
    ffi::{c_char, c_void, CStr, CString},
    sync::{Arc, OnceLock},
};
use tauri::{window::WindowBuilder, Manager};

static APP: OnceLock<tauri::AppHandle> = OnceLock::new();
#[derive(Deserialize)]
struct Request {
    method: String,
    path: String,
    headers: HashMap<String, String>,
    body: Option<String>,
}
fn dispatch(kind: &str, data: &str) -> Option<Value> {
    let app = APP.get()?;
    let window = app.get_window("main")?;
    match kind {
        "api" => {
            let r: Request = serde_json::from_str(data).ok()?;
            Some(
                match crate::sidecar_http::sidecar_http(r.method, r.path, r.headers, r.body) {
                    Ok(response) => json!(response),
                    Err(error) => json!({"error":error}),
                },
            )
        }
        "magnet" | "state" => {
            let m = app.try_state::<Arc<crate::magnet::host::Magnet>>()?;
            let state = if kind == "magnet" {
                m.toggle(&window).ok()?
            } else {
                m.snapshot()
            };
            Some(json!(state.enabled))
        }
        "switch" => {
            // Swift invokes this off the main thread. NSWorkspace must finish
            // and confirm the expected bundle before reporting success.
            let result = tauri::async_runtime::block_on(crate::family_switch::family_switch(
                app.clone(),
                data.to_owned(),
            ));
            Some(json!(matches!(result.as_deref(), Ok("focused"))))
        }
        "autostart" => {
            use tauri_plugin_autostart::ManagerExt;
            let manager = app.autolaunch();
            match data {
                "on" => manager.enable().ok()?,
                "off" => manager.disable().ok()?,
                "read" => (),
                _ => return None,
            };
            Some(json!(manager.is_enabled().ok()?))
        }
        "browser-preview" => {
            let (browser, profile): (String, String) = serde_json::from_str(data).ok()?;
            let cards = crate::browsers::list_browser_profiles();
            let card = cards.iter().find(|c| c.installed && c.id == browser)?;
            card.profiles.iter().find(|p| p.id == profile)?;
            let rows = crate::browser_passwords::import_browser_logins(browser, profile).ok()?;
            Some(json!(rows))
        }
        "autofill" => {
            crate::browsers::open_autofill_demo(data.into()).ok()?;
            Some(json!(true))
        }
        "provider-page" => {
            crate::provider_key_create::open_provider_key_page(data.into()).ok()?;
            Some(json!(true))
        }
        "provider-status" => {
            let item: crate::provider_key_check::KeyCheckRequest =
                serde_json::from_str(data).ok()?;
            let result = tauri::async_runtime::block_on(
                crate::provider_key_check::check_provider_keys(vec![item]),
            );
            Some(json!(result.first()?))
        }
        "opencode" => {
            let key = tauri::async_runtime::block_on(
                crate::opencode_import::import_opencode_openrouter(window),
            )
            .ok()?;
            Some(json!(key))
        }
        "daily-offer" => Some(json!(tauri::async_runtime::block_on(
            crate::kiros_broker::kiros_offer(window, data.into())
        )
        .ok()?)),
        "worker-offer" => {
            if window.label() != "main" { return None; }
            let (account, id) = serde_json::from_str(data).ok()?;
            crate::kiros_cli_broker::worker_offer(account, id)
        }
        "cli-offer" => {
            let (account, id) = serde_json::from_str(data).ok()?;
            tauri::async_runtime::block_on(crate::kiros_cli_broker::kiros_cli_offer(
                window, account, id,
            ))
            .ok()
        }
        "cli-cancel" => {
            let (account, id) = serde_json::from_str(data).ok()?;
            tauri::async_runtime::block_on(crate::kiros_cli_broker::kiros_cli_cancel(
                window, account, id,
            ))
            .ok()?;
            Some(json!(true))
        }
        "daily-finish" | "cli-finish" => {
            let (id, account, key) = serde_json::from_str(data).ok()?;
            let outcome = if kind == "cli-finish" {
                tauri::async_runtime::block_on(crate::kiros_cli_broker::kiros_cli_finish(
                    window, id, account, key,
                ))
            } else {
                tauri::async_runtime::block_on(crate::kiros_broker::kiros_finish(
                    window, id, account, key,
                ))
            };
            Some(json!(outcome.ok()?))
        }
        "profiles" => Some(json!(crate::browsers::list_browser_profiles())),
        "extension" => Some(json!(crate::browsers::extension_install(data.into()).ok()?)),
        "open" => {
            crate::browsers::open_browser_for_extension(data.into()).ok()?;
            Some(json!(true))
        }
        "tollgate" => {
            crate::tollgate_link::open_tollgate_dashboard().ok()?;
            Some(json!(true))
        }
        _ => None,
    }
}
unsafe extern "C" fn request(kind: *const c_char, data: *const c_char) -> *mut c_char {
    std::panic::catch_unwind(|| {
        if kind.is_null() || data.is_null() {
            return None;
        }
        let result = dispatch(
            CStr::from_ptr(kind).to_str().ok()?,
            CStr::from_ptr(data).to_str().ok()?,
        )?;
        Some(CString::new(result.to_string()).ok()?.into_raw())
    })
    .ok()
    .flatten()
    .unwrap_or(std::ptr::null_mut())
}
unsafe extern "C" fn release(ptr: *mut c_char) {
    use zeroize::Zeroize;
    if !ptr.is_null() {
        CString::from_raw(ptr).into_bytes().zeroize()
    }
}
pub fn create(app: &mut tauri::App, hidden: bool) -> Result<(), Box<dyn std::error::Error>> {
    extern "C" {
        fn ap4_native(
            window: *mut c_void,
            request: unsafe extern "C" fn(*const c_char, *const c_char) -> *mut c_char,
            release: unsafe extern "C" fn(*mut c_char),
        ) -> bool;
    }
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|x| x.label == "main")
        .ok_or("main configuration missing")?;
    let window = WindowBuilder::from_config(app, config)?
        .visible(false)
        .build()?;
    APP.set(app.handle().clone())
        .map_err(|_| "duplicate native host")?;
    if !unsafe { ap4_native(window.ns_window()?, request, release) } {
        return Err("4AllPass native startup failed".into());
    }
    if !hidden {
        window.show()?
    }
    Ok(())
}

// Prevent the release macro from embedding frontendDist for the native desk.
pub struct NoWebAssets;
impl<R: tauri::Runtime> tauri::Assets<R> for NoWebAssets {
    fn get(&self, _: &tauri::utils::assets::AssetKey) -> Option<std::borrow::Cow<'_, [u8]>> {
        None
    }
    fn iter(&self) -> Box<tauri::utils::assets::AssetsIter<'_>> {
        Box::new(std::iter::empty())
    }
    fn csp_hashes(
        &self,
        _: &tauri::utils::assets::AssetKey,
    ) -> Box<dyn Iterator<Item = tauri::utils::assets::CspHash<'_>> + '_> {
        Box::new(std::iter::empty())
    }
}
