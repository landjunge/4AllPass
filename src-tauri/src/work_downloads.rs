use std::{
    fs,
    io::{self, ErrorKind},
    os::unix::fs::DirBuilderExt,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{webview::DownloadEvent, Manager, WebviewWindowBuilder};

static EXPORT_SEQUENCE: AtomicU64 = AtomicU64::new(0);

fn encrypted_export_stem(filename: &str) -> Option<&str> {
    let stem = filename.strip_suffix(".json")?;
    let stem = match stem.rsplit_once(" (") {
        Some((base, suffix))
            if suffix.strip_suffix(')').is_some_and(|number| {
                !number.is_empty() && number.bytes().all(|byte| byte.is_ascii_digit())
            }) =>
        {
            base
        }
        _ => stem,
    };
    if stem == "4allpass-backup"
        || stem.strip_prefix("4allpass-share-").is_some_and(|slug| {
            (1..=32).contains(&slug.len())
                && slug
                    .bytes()
                    .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-')
        })
    {
        Some(stem)
    } else {
        None
    }
}

fn directory(path: &Path) -> io::Result<()> {
    match fs::DirBuilder::new().mode(0o700).create(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == ErrorKind::AlreadyExists => {
            if fs::symlink_metadata(path)?.is_dir() {
                Ok(())
            } else {
                Err(error)
            }
        }
        Err(error) => Err(error),
    }
}

fn export_destination(documents: &Path, stem: &str) -> io::Result<PathBuf> {
    let family = documents.join("KiraBridge Family");
    directory(&family)?;
    let folder = family.join("4AllPass");
    directory(&folder)?;
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(io::Error::other)?;
    let sequence = EXPORT_SEQUENCE.fetch_add(1, Ordering::Relaxed);
    Ok(folder.join(format!(
        "{stem}-{}-{}-{sequence}.json",
        timestamp.as_millis(),
        std::process::id(),
    )))
}

pub fn create_main(app: &mut tauri::App, hidden: bool) -> tauri::Result<()> {
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|window| window.label == "main")
        .expect("4AllPass main window is configured");
    let window = WebviewWindowBuilder::from_config(app, config)?
        .visible(!hidden && config.visible)
        .on_download(|window, event| {
            let DownloadEvent::Requested { url, destination } = event else {
                return true;
            };
            if !url.as_str().starts_with("blob:tauri://localhost/") {
                return true;
            }
            let Some(stem) = destination
                .file_name()
                .and_then(|name| name.to_str())
                .and_then(encrypted_export_stem)
            else {
                return true;
            };
            match window
                .path()
                .document_dir()
                .map_err(io::Error::other)
                .and_then(|documents| export_destination(&documents, stem))
            {
                Ok(path) => {
                    *destination = path;
                    true
                }
                Err(error) => {
                    eprintln!("4AllPass work folder unavailable: {}", error.kind());
                    false
                }
            }
        })
        .build()?;
    extern "C" {
        fn ap4_mount(view: *mut std::ffi::c_void);
    }
    // Tauri supplies the main WKWebView on the AppKit thread. Swift borrows
    // the pointer for this call and keeps only a weak reference to the view.
    window.with_webview(|view| unsafe { ap4_mount(view.inner()) })?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_encrypted_backups_and_shares_are_work_files() {
        assert_eq!(
            encrypted_export_stem("4allpass-backup (2).json"),
            Some("4allpass-backup")
        );
        assert_eq!(
            encrypted_export_stem("4allpass-share-entry.json"),
            Some("4allpass-share-entry")
        );
        for filename in [
            "4allpass-emergency-kit-123.txt",
            "4allpass-share-../unsafe.json",
            "other.json",
        ] {
            assert_eq!(encrypted_export_stem(filename), None);
        }
    }

    #[test]
    fn destinations_stay_inside_the_app_folder_and_do_not_repeat() {
        let documents = std::env::temp_dir().join(format!(
            "4ap-export-test-{}-{}",
            std::process::id(),
            EXPORT_SEQUENCE.fetch_add(1, Ordering::Relaxed),
        ));
        fs::create_dir(&documents).unwrap();
        let first = export_destination(&documents, "4allpass-backup").unwrap();
        let second = export_destination(&documents, "4allpass-backup").unwrap();
        assert_eq!(
            first.parent(),
            Some(documents.join("KiraBridge Family/4AllPass").as_path())
        );
        assert_ne!(first, second);
        assert!(first.parent().unwrap().is_dir());
        assert!(!first.exists() && !second.exists());
        fs::remove_dir_all(documents).unwrap();
    }
}
