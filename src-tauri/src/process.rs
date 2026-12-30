use std::{
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::Mutex,
};

use tauri::Manager;

pub const CORE_HOST: &str = "127.0.0.1";
pub const CORE_PORT: u16 = 8788;

pub struct CoreProcess(pub Mutex<Option<Child>>);

pub fn core_up() -> bool {
    std::net::TcpStream::connect((CORE_HOST, CORE_PORT)).is_ok()
}

fn repo_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .expect("src-tauri is inside the repo")
        .to_path_buf()
}

fn sidecar_triple() -> &'static str {
    if cfg!(all(target_os = "macos", target_arch = "aarch64")) {
        "aarch64-apple-darwin"
    } else if cfg!(all(target_os = "macos", target_arch = "x86_64")) {
        "x86_64-apple-darwin"
    } else if cfg!(all(target_os = "windows", target_arch = "aarch64")) {
        "aarch64-pc-windows-msvc"
    } else if cfg!(all(target_os = "windows", target_arch = "x86_64")) {
        "x86_64-pc-windows-msvc"
    } else if cfg!(all(target_os = "linux", target_arch = "aarch64")) {
        "aarch64-unknown-linux-gnu"
    } else if cfg!(all(target_os = "linux", target_arch = "x86_64")) {
        "x86_64-unknown-linux-gnu"
    } else {
        "unknown"
    }
}

pub fn bundled_core() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?;
    let name = if cfg!(windows) { "fourallpass-core.exe" } else { "fourallpass-core" };
    let beside = dir.join(name);
    beside.is_file().then_some(beside)
}

fn repo_core() -> Option<PathBuf> {
    let triple = sidecar_triple();
    let dir = repo_root().join("src-tauri/binaries");
    for name in [
        format!("fourallpass-core-{triple}"),
        format!("fourallpass-core-{triple}.exe"),
    ] {
        let path = dir.join(name);
        if path.is_file() {
            return Some(path);
        }
    }
    None
}

fn spawn_core_command(bin: PathBuf) -> Command {
    let mut command = Command::new(bin);
    command
        .stdin(Stdio::piped())
        .stdout(Stdio::inherit())
        .stderr(Stdio::inherit())
        .env("FOURALLPASS_SIDECAR", "1");
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.process_group(0);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

fn is_installed_core(bin: &std::path::Path) -> bool {
    let (Some(dir), Some(name)) = (bin.parent(), bin.file_name()) else { return false; };
    let Ok(meta) = bin.symlink_metadata() else { return false; };
    if !meta.file_type().is_file() { return false; }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
        if meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 { return false; }
    }
    let (Ok(parent), Ok(real)) = (dir.canonicalize(), bin.canonicalize()) else { return false; };
    #[cfg(not(windows))]
    if parent != dir { return false; }
    real == parent.join(name)
}

pub fn spawn_core() -> Result<Child, String> {
    if cfg!(not(debug_assertions)) {
        let bin = bundled_core().ok_or("Missing installed 4AllPass core")?;
        if !is_installed_core(&bin) {
            return Err("Redirected 4AllPass core".into());
        }
        return spawn_core_command(bin)
            .env_remove("FOURALLPASS_DATA_DIR")
            .spawn()
            .map_err(|err| format!("spawn installed core: {err}"));
    }
    if let Some(bin) = bundled_core().or_else(repo_core) {
        return spawn_core_command(bin)
            .spawn()
            .map_err(|err| format!("spawn bundled core: {err}"));
    }
    let root = repo_root();
    let python = root.join(if cfg!(windows) { "backend/.venv/Scripts/python.exe" } else { "backend/.venv/bin/python" });
    if !python.is_file() {
        return Err("Missing development core environment".into());
    }
    Command::new(python)
        .current_dir(root.join("backend"))
        .args(["-m", "app.local"])
        .env("FOURALLPASS_SIDECAR", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::inherit())
        .stderr(Stdio::inherit())
        .spawn()
        .map_err(|err| format!("spawn local core: {err}"))
}

pub fn kill_core(app: &tauri::AppHandle) {
    if let Some(state) = app.try_state::<CoreProcess>() {
        if let Ok(mut slot) = state.0.lock() {
            if let Some(mut child) = slot.take() {
                #[cfg(unix)]
                {
                    let pgid = child.id().to_string();
                    let _ = Command::new("kill")
                        .args(["-TERM", &format!("-{pgid}")])
                        .status();
                }
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }
}

pub(crate) static DESKTOP_PAIR: std::sync::OnceLock<(u32, String)> = std::sync::OnceLock::new();

pub(crate) fn pair_child(child: &mut Child) -> std::io::Result<()> {
    use std::io::Write;
    let mut random = [0u8; 32];
    #[cfg(unix)]
    {
        use std::io::Read;
        std::fs::File::open("/dev/urandom")?.read_exact(&mut random)?;
    }
    #[cfg(windows)]
    {
        #[link(name = "bcrypt")]
        extern "system" {
            fn BCryptGenRandom(handle: *mut std::ffi::c_void, data: *mut u8, len: u32, flags: u32) -> i32;
        }
        // BCRYPT_USE_SYSTEM_PREFERRED_RNG, output buffer owned by this frame.
        if unsafe { BCryptGenRandom(std::ptr::null_mut(), random.as_mut_ptr(), 32, 2) } != 0 {
            return Err(std::io::Error::other("OS random source unavailable"));
        }
    }
    let token: String = random.iter().map(|b| format!("{b:02x}")).collect();
    child.stdin.take().ok_or_else(|| std::io::Error::other("missing child pipe"))?
        .write_all(token.as_bytes())?;
    DESKTOP_PAIR.set((child.id(), token))
        .map_err(|_| std::io::Error::other("already paired"))
}


#[cfg(test)]
mod pairing_tests {
    use super::*;

    #[test]
    fn installed_sidecar_must_be_a_real_file() {
        let dir = std::env::temp_dir().join(format!("ap4-pairing-{}", std::process::id()));
        std::fs::create_dir(&dir).unwrap();
        let dir = dir.canonicalize().unwrap();
        let bin = dir.join("fixture-core");
        assert!(!is_installed_core(&bin));
        std::fs::write(&bin, b"fixture").unwrap();
        assert!(is_installed_core(&bin));
        #[cfg(unix)]
        {
            let alias = dir.join("alias");
            std::os::unix::fs::symlink(&bin, &alias).unwrap();
            assert!(!is_installed_core(&alias));
            std::fs::remove_file(alias).unwrap();
        }
        std::fs::remove_file(bin).unwrap();
        std::fs::remove_dir(dir).unwrap();
    }
}
