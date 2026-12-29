#!/bin/sh
# 4AllPass one-command install. POSIX sh. Installs the app only — not Node,
# Python, Docker, or Postgres. Does not touch the vault folder.
#
# curl -fsSL https://raw.githubusercontent.com/landjunge/4AllPass/main/scripts/install.sh | sh
#
# Channel: GitHub release tag `v0.1.2-rc.3` (override: FOURALLPASS_RELEASE=tag).
# SHA-256 sidecar is required. Not notarized. Alternative: save this file,
# read it, then: sh install.sh
#
# Unlock is still the vault password. FastAPI mints no tokens.

set -eu

REPO="landjunge/4AllPass"
CHANNEL="${FOURALLPASS_RELEASE:-v0.1.2-rc.3}"
API="https://api.github.com/repos/${REPO}/releases/tags/${CHANNEL}"
VAULT_LINUX="${HOME}/.local/share/4allpass"

die() {
  printf '%s\n' "$*" >&2
  exit 1
}

os=$(uname -s)
arch=$(uname -m)

asset_suffix() {
  if [ "$os" = Darwin ] && [ "$arch" = x86_64 ]; then
    printf '%s\n' "_x64.dmg"
  elif [ "$os" = Darwin ] && [ "$arch" = arm64 ]; then
    printf '%s\n' "_aarch64.dmg"
  elif [ "$os" = Linux ] && [ "$arch" = x86_64 ]; then
    printf '%s\n' "_amd64.AppImage"
  elif [ "$os" = Linux ] && [ "$arch" = amd64 ]; then
    printf '%s\n' "_amd64.AppImage"
  elif [ "$os" = Darwin ]; then
    die "Unsupported Mac CPU: ${arch}. Need x86_64 or arm64."
  elif [ "$os" = Linux ]; then
    die "Unsupported Linux CPU: ${arch}. Need x86_64."
  else
    die "Unsupported OS: ${os}. Windows: irm https://raw.githubusercontent.com/landjunge/4AllPass/main/scripts/install.ps1 | iex"
  fi
}

# Only assets[].browser_download_url — never the release body, which GitHub
# serializes first and may contain an older DMG link.
pick_asset_url() {
  printf '%s\n' "$1" | grep -o '"browser_download_url":[[:space:]]*"[^"]*"' | sed 's/.*"\(https:\/\/[^"]*\)".*/\1/' | grep "${2}$" | head -n 1
}

if [ "${1:-}" = "--suffix-only" ]; then
  asset_suffix
  exit 0
fi

if [ "${1:-}" = "--print-channel" ]; then
  printf '%s\n' "$CHANNEL"
  exit 0
fi

if [ "${1:-}" = "--pick-from-json" ]; then
  suffix=${2:-}
  file=${3:-}
  [ -n "$suffix" ] && [ -n "$file" ] || die "usage: install.sh --pick-from-json SUFFIX FILE"
  json=$(cat "$file") || die "Could not read ${file}"
  url=$(pick_asset_url "$json" "$suffix")
  [ -n "$url" ] || die "No release asset matching *${suffix}."
  printf '%s\n' "$url"
  exit 0
fi

suffix=$(asset_suffix)

printf '%s\n' "4AllPass install"
printf '%s\n' "Channel ${CHANNEL} · GitHub ${REPO}"
printf '%s\n' "Alpha. Not notarized. SHA-256 is not GitHub-account security."
printf '%s\n' "Vault folders are never deleted."

json=$(curl -fsSL "$API") || die "Could not load GitHub release tag ${CHANNEL}."

# Must end with the suffix so *.dmg.sha256 is not picked as the installer.
url=$(pick_asset_url "$json" "$suffix")
[ -n "$url" ] || die "No ${CHANNEL} asset matching *${suffix}. See https://github.com/${REPO}/releases/tag/${CHANNEL}"

asset=$(printf '%s\n' "$url" | sed 's|.*/||')
tag=$(printf '%s\n' "$json" | grep -o '"tag_name":[[:space:]]*"[^"]*"' | head -n 1 | sed 's/.*"\([^"]*\)".*/\1/')
[ -n "$tag" ] || tag="$CHANNEL"

if [ "${1:-}" = "--dry-run" ]; then
  printf '%s\n' "tag ${tag}"
  printf '%s\n' "asset ${asset}"
  printf '%s\n' "$url"
  exit 0
fi

tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
curl -fL --progress-bar -o "$tmp" "$url" || die "Download failed: $url"

sum_url="${url}.sha256"
expect=$(curl -fsSL "$sum_url" | awk '{print $1}') || die "No SHA-256 sidecar for this asset (${sum_url})."
[ -n "$expect" ] || die "Empty SHA-256 sidecar."
if command -v sha256sum >/dev/null 2>&1; then
  got=$(sha256sum "$tmp" | awk '{print $1}')
else
  got=$(shasum -a 256 "$tmp" | awk '{print $1}')
fi
[ "$got" = "$expect" ] || die "SHA-256 mismatch. Abort. Expected ${expect}, got ${got}."
printf '%s\n' "tag ${tag} · ${asset}"
printf '%s\n' "SHA-256 ${got}"
printf '%s\n' "SHA-256 ok."

if [ "$os" = Darwin ]; then
  # macOS package transaction. Keep this section self-contained for curl | sh.
  dest=/Applications/4AllPass.app
  [ -w /Applications ] || die "No permission for /Applications. No copy installed."
  command -v python3 >/dev/null || die "Python 3 required for atomic macOS update."
  mnt=$(mktemp -d)
  trap 'rm -f "$tmp"; hdiutil detach "$mnt" >/dev/null 2>&1 || true; rmdir "$mnt" 2>/dev/null || true' EXIT
  hdiutil attach "$tmp" -readonly -nobrowse -quiet -mountpoint "$mnt" || die "Could not mount DMG."
  python3 -I - "$mnt" "$dest" "$arch" <<'PY'
import ctypes, os, shutil, subprocess, sys, tempfile
from pathlib import Path

mount, app = map(Path, sys.argv[1:3])
arch = sys.argv[3]
mount = mount.resolve(strict=True)
source = mount / "4AllPass.app"
if app != Path("/Applications/4AllPass.app") or app.parent.resolve() != app.parent:
    sys.exit("Unexpected installation root")
if list(mount.glob("*.app")) != [source]:
    sys.exit("Expected exactly one 4AllPass.app")
def call(*args):
    subprocess.run([str(x) for x in args], check=True)

def idle():
    for process in ("fourallpass", "fourallpass-core"):
        if subprocess.run(["/usr/bin/pgrep", "-x", process], stdout=subprocess.DEVNULL).returncode != 1:
            sys.exit("Close 4AllPass before updating")
    if os.path.lexists(Path.home() / "Applications/4AllPass.app"):
        sys.exit("Existing second copy in ~/Applications. Resolve explicitly first.")

def verify(bundle):
    if bundle.resolve() != bundle or not bundle.is_dir():
        sys.exit("Invalid or redirected application")
    info = bundle / "Contents/Info.plist"
    ident = subprocess.check_output(["/usr/libexec/PlistBuddy", "-c", "Print CFBundleIdentifier", str(info)])
    if ident.strip() != b"de.netzwerkpunkt.fourallpass":
        sys.exit("Unexpected bundle identifier")
    for name in ("fourallpass", "fourallpass-core"):
        binary = bundle / "Contents/MacOS" / name
        if binary.resolve() != binary or not os.access(binary, os.X_OK):
            sys.exit("Missing or redirected binary")
        call("/usr/bin/lipo", binary, "-verify_arch", arch)
    call("/usr/bin/codesign", "--verify", "--deep", "--strict", bundle)

def exchange(a, b):
    rename = ctypes.CDLL(None, use_errno=True).renamex_np
    if rename(os.fsencode(a), os.fsencode(b), 2):  # RENAME_SWAP
        raise OSError(ctypes.get_errno(), "Atomic exchange failed")

idle()
verify(source)
old = os.path.lexists(app)
if old:
    verify(app)
    marker = b"fourallpass-native-desk"
    executable = "Contents/MacOS/fourallpass"
    if marker in (app / executable).read_bytes() and marker not in (source / executable).read_bytes():
        sys.exit("Refusing to replace native 4AllPass with an older desktop shell")
    root = Path.home() / "Library/Application Support/4AllPass-Rollback"
    if root.resolve() != root:
        sys.exit("Redirected rollback path")
    root.mkdir(mode=0o700, parents=True, exist_ok=True)
    if root.stat().st_uid != os.getuid() or root.stat().st_mode & 0o077:
        sys.exit("Rollback directory must be private")
    backup = Path(tempfile.mkdtemp(prefix="Update-", dir=root)) / app.name
    call("/usr/bin/ditto", app, backup)
    verify(backup)
    call("/usr/bin/diff", "-qr", app, backup)
    print("Verified application backup:", backup, flush=True)

stage = Path(tempfile.mkdtemp(prefix=".4allpass-", dir=app.parent)) / app.name
try:
    call("/usr/bin/ditto", source, stage)
    verify(stage)
    call("/usr/bin/diff", "-qr", source, stage)
    idle()
    if old:
        call("/usr/bin/diff", "-qr", app, backup)
        exchange(app, stage)
    else:
        if os.path.lexists(app):
            sys.exit("Installation changed during staging")
        stage.rename(app)
    try:
        verify(app)
        call("/usr/bin/diff", "-qr", source, app)
    except BaseException:
        if old:
            exchange(app, stage)
        else:
            app.rename(stage)
        raise
finally:
    shutil.rmtree(stage.parent)
print("Installed and verified", app, "without starting it. Vault location unchanged.")
PY
elif [ "$os" = Linux ]; then
  bin="${HOME}/.local/bin"
  mkdir -p "$bin"
  install_path="${bin}/4allpass"
  cp "$tmp" "$install_path"
  chmod +x "$install_path"
  printf '%s\n' "✓ 4AllPass installiert / installed"
  printf '%s\n' "  ${install_path}"
  printf '%s\n' "  Vault stays in: ${VAULT_LINUX}"
  printf '%s\n' "4AllPass wird gestartet... / Starting 4AllPass..."
  "$install_path" >/dev/null 2>&1 &
fi
