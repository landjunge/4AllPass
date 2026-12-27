//! Owner-triggered transfer to the local main vault webview only.
//! No caller-supplied paths, destinations, provider choice, logs or plaintext files.
#[cfg(target_os = "macos")]
use rusqlite::{Connection, OpenFlags};
#[cfg(target_os = "macos")]
use zeroize::Zeroizing;

#[cfg(target_os = "macos")]
fn read_active(db: &Connection) -> Option<Zeroizing<String>> {
    let mut statement = db
        .prepare(
            "SELECT json_extract(value,'$.type'), json_extract(value,'$.key')
         FROM credential WHERE integration_id='openrouter' AND active=1 LIMIT 2",
        )
        .ok()?;
    let mut rows = statement.query([]).ok()?;
    let row = rows.next().ok()??;
    if row.get::<_, String>(0).ok()? != "key" {
        return None;
    }
    let key = Zeroizing::new(row.get::<_, String>(1).ok()?);
    if rows.next().ok()?.is_some()
        || !key.starts_with("sk-or-")
        || !(20..=512).contains(&key.len())
        || !key
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
    {
        return None;
    }
    Some(key)
}

#[cfg(target_os = "macos")]
fn verified() -> Option<String> {
    use crate::provider_key_check::{verify_openrouter, KeyCheckStatus};
    use std::os::unix::fs::MetadataExt;
    let path = std::env::home_dir()?.join(".local/share/opencode/opencode.db");
    let meta = path.symlink_metadata().ok()?;
    if !meta.is_file()
        || meta.uid() != unsafe { libc::geteuid() }
        || meta.mode() & 0o077 != 0
        || path.canonicalize().ok()? != path
    {
        return None;
    }
    let db = Connection::open_with_flags(
        path,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NOFOLLOW,
    )
    .ok()?;
    db.execute_batch("PRAGMA trusted_schema=OFF; PRAGMA query_only=ON;")
        .ok()?;
    let key = read_active(&db)?;
    if verify_openrouter(key.as_str()) != KeyCheckStatus::Valid || read_active(&db)? != key {
        return None;
    }
    Some(key.to_string())
}

#[tauri::command]
pub async fn import_opencode_openrouter(window: tauri::WebviewWindow) -> Result<String, ()> {
    if window.label() != "main" {
        return Err(());
    }
    #[cfg(target_os = "macos")]
    return tauri::async_runtime::spawn_blocking(verified)
        .await
        .map_err(|_| ())?
        .ok_or(());
    #[cfg(not(target_os = "macos"))]
    Err(())
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;
    #[test]
    fn only_a_unique_active_openrouter_key_can_be_selected() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch("CREATE TABLE credential(integration_id,active,value);")
            .unwrap();
        let add = |name: &str, active: i64, v: &str| {
            db.execute(
                "INSERT INTO credential VALUES (?1,?2,?3)",
                rusqlite::params![
                    name,
                    active,
                    serde_json::json!({"type":"key","key":v}).to_string()
                ],
            )
            .unwrap();
        };
        let fixture = "sk-or-synthetic-fixture-only";
        add("other", 1, fixture);
        add("openrouter", 0, fixture);
        assert!(read_active(&db).is_none());
        add("openrouter", 1, fixture);
        assert!(read_active(&db).is_some());
        add("openrouter", 1, fixture);
        assert!(read_active(&db).is_none());
        db.execute_batch("DELETE FROM credential").unwrap();
        add("openrouter", 1, "wrong-provider-example");
        assert!(read_active(&db).is_none());
    }
}
