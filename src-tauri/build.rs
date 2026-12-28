include!("src/command_contract.rs");

fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        build_desktop();
    }
    if (std::env::var_os("CARGO_FEATURE_NATIVE_ACL_PROBE").is_some()
        || std::env::var_os("CARGO_FEATURE_NATIVE_NORMAL_JOURNEY_PROBE").is_some())
        && std::env::var("PROFILE").as_deref() == Ok("release")
    {
        panic!("native probes are excluded from release builds");
    }
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(APP_COMMAND_NAMES)),
    )
    .expect("build own-command ACL");
}

fn build_desktop() {
    use std::{env, process::Command};
    println!("cargo:rerun-if-changed=swift");
    let out = env::var("OUT_DIR").unwrap();
    let arch = env::var("CARGO_CFG_TARGET_ARCH").unwrap();
    let cpu = if arch == "aarch64" { "arm64" } else { &arch };
    let compiler = Command::new("xcrun")
        .args(["--find", "swiftc"])
        .output()
        .unwrap();
    let path = String::from_utf8(compiler.stdout).unwrap();
    let usr = std::path::Path::new(path.trim())
        .parent()
        .unwrap()
        .parent()
        .unwrap();
    let sdk = Command::new("xcrun")
        .args(["--show-sdk-path"])
        .output()
        .unwrap();
    let sdk = String::from_utf8(sdk.stdout).unwrap();
    let status = Command::new(path.trim())
        .args([
            "-sdk",
            sdk.trim(),
            "-target",
            &format!("{cpu}-apple-macosx12.0"),
            "-parse-as-library",
            "-emit-library",
            "-static",
            "-module-name",
            "AP4Desktop",
            "swift/Desktop.swift",
            "swift/FamilyHeader.swift",
            "-o",
            &format!("{out}/libAP4Desktop.a"),
        ])
        .status()
        .expect("swiftc");
    assert!(status.success(), "SwiftUI desktop build failed");
    println!("cargo:rustc-link-search=native={out}");
    println!(
        "cargo:rustc-link-search=native={}/lib/swift/macosx",
        usr.display()
    );
    println!(
        "cargo:rustc-link-search=native={}/usr/lib/swift",
        sdk.trim()
    );
    println!("cargo:rustc-link-lib=static=AP4Desktop");
    println!("cargo:rustc-link-arg=-Wl,-rpath,/usr/lib/swift");
}
