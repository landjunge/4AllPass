//! The bundled main webview supplies only the fixed family product ID.

#[cfg(any(not(target_os = "macos"), test))]
#[path = "family_switch_broker.rs"]
mod broker;

#[tauri::command]
pub async fn family_switch(window: tauri::WebviewWindow, target: String) -> Result<String, String> {
    if window.label() != "main" {
        return Err("Family switching belongs to the main window".into());
    }
    #[cfg(target_os = "macos")]
    {
        use std::sync::{atomic::AtomicBool, Arc, OnceLock};
        static BUSY: OnceLock<Arc<AtomicBool>> = OnceLock::new();
        crate::family_magnet::focus(window, &target, BUSY.get_or_init(Arc::default).clone()).await
    }
    #[cfg(not(target_os = "macos"))]
    broker::switch(target).await
}
