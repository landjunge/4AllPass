// Only the desktop process contacts the fixed KiraBridge broker. No vault input.
#[cfg(target_os = "macos")]
fn request(cleanup: bool) -> Option<serde_json::Value> {
    use std::{
        io::{BufRead, BufReader, Read, Write},
        os::{fd::AsRawFd, unix::net::UnixStream},
        time::Duration,
    };
    let uid = unsafe { libc::geteuid() };
    let mut socket =
        UnixStream::connect(format!("/private/tmp/kbfamily-{uid}/account.sock")).ok()?;
    let timeout = Some(Duration::from_secs(10));
    socket.set_read_timeout(timeout).ok()?;
    socket.set_write_timeout(timeout).ok()?;
    let mut pid: libc::pid_t = 0;
    let mut len = std::mem::size_of_val(&pid) as libc::socklen_t;
    let mut peer = 0;
    let mut group = 0;
    let mut buf = [0u8; 4096];
    unsafe {
        if libc::getpeereid(socket.as_raw_fd(), &mut peer, &mut group) != 0
            || peer != uid
            || libc::getsockopt(
                socket.as_raw_fd(),
                libc::SOL_LOCAL,
                libc::LOCAL_PEERPID,
                (&mut pid as *mut libc::pid_t).cast(),
                &mut len,
            ) != 0
            || pid <= 1
        {
            return None;
        }
        let count = libc::proc_pidpath(pid, buf.as_mut_ptr().cast(), buf.len() as u32);
        if count <= 0
            || buf.get(..count as usize)?
                != b"/Applications/KiraBridge.app/Contents/MacOS/KiraBridge"
        {
            return None;
        }
    }
    let body: &[u8] = if cleanup {
        b"{\"action\":\"keeper_local\"}\n"
    } else {
        b"{\"action\":\"identity\"}\n"
    };
    socket.write_all(body).ok()?;
    let mut line = String::new();
    BufReader::new(socket.take(1025))
        .read_line(&mut line)
        .ok()?;
    if line.len() > 1024 || !line.ends_with('\n') {
        return None;
    }
    let data: serde_json::Value = serde_json::from_str(&line).ok()?;
    if (cleanup && data["operation"] != "local_vault_cleanup")
        || (!cleanup && data["app"] != "4allpass")
    {
        return None;
    }
    let mut result = serde_json::Map::new();
    let fields: &[&str] = if cleanup {
        &["account", "device", "owner", "vault"]
    } else {
        &["account", "device"]
    };
    for &field in fields {
        let v = data[field].as_str()?;
        if v.len() != 36
            || !v.bytes().enumerate().all(|(i, c)| {
                if [8, 13, 18, 23].contains(&i) {
                    c == b'-'
                } else {
                    c.is_ascii_hexdigit()
                }
            })
        {
            return None;
        }
        result.insert(field.to_owned(), v.into());
    }
    Some(result.into())
}
#[tauri::command]
pub async fn family_cleanup_scope() -> Option<serde_json::Value> {
    #[cfg(target_os = "macos")]
    {
        tauri::async_runtime::spawn_blocking(|| {
            let identity = request(false)?;
            let permission = request(true)?;
            if permission["account"] != identity["account"]
                || permission["device"] != identity["device"]
            {
                return None;
            }
            Some(permission)
        })
        .await
        .ok()
        .flatten()
    }
    #[cfg(not(target_os = "macos"))]
    {
        None
    }
}

#[cfg(target_os = "macos")]
pub fn focus(active: bool) {
    use std::sync::Mutex;
    static SESSION: Mutex<(u64, Option<serde_json::Value>)> = Mutex::new((0, None));
    let generation = {
        let Ok(mut state) = SESSION.lock() else {
            return;
        };
        state.0 = state.0.wrapping_add(1);
        state.1 = None;
        state.0
    };
    if active {
        tauri::async_runtime::spawn_blocking(move || {
            let identity = request(false);
            if let Ok(mut state) = SESSION.lock() {
                if state.0 == generation {
                    state.1 = identity;
                }
            }
        });
    }
}
