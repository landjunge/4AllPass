#!/bin/sh
# 4AllPass one-command install. POSIX sh. Installs the app only — not Node,
# Python, Docker, or Postgres. Does not touch the vault folder.
#
# curl -fsSL https://raw.githubusercontent.com/landjunge/4AllPass/main/scripts/install.sh | sh
#
# Channel: GitHub release tag `v0.1.2-rc.3` (override: FOURALLPASS_RELEASE=tag).
# SHA-256 sidecar is required. Mac terminal updates require an approved PKG.
# Save and review the script before running it.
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
    printf '%s\n' "_x64.pkg"
  elif [ "$os" = Darwin ] && [ "$arch" = arm64 ]; then
    printf '%s\n' "_aarch64.pkg"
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
# serializes first and may contain a previous installer link.
pick_asset_url() {
  case "$2" in
    _x64.pkg|_aarch64.pkg)
      printf '%s\n' "$1" | python3 -I -c '
import json, sys
release = json.load(sys.stdin)
tag, suffix = sys.argv[1:]
if release["tag_name"] != tag or release["draft"]:
    sys.exit(1)
name = "4AllPass_" + tag[1:] + suffix
url = f"https://github.com/landjunge/4AllPass/releases/download/{tag}/{name}"
assets = [a for a in release["assets"] if a["name"] == name]
if len(assets) != 1 or assets[0]["state"] != "uploaded" or assets[0]["browser_download_url"] != url:
    sys.exit(1)
print(url)
' "$CHANNEL" "$2"
      return ;;
    _amd64.AppImage) ;;
    *) return 1 ;;
  esac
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
  url=$(pick_asset_url "$json" "$suffix") || die "No matching verified release asset. Use the direct download for this platform."
  [ -n "$url" ] || die "No release asset matching *${suffix}."
  printf '%s\n' "$url"
  exit 0
fi

suffix=$(asset_suffix)

if [ "$os" = Darwin ]; then
  command -v python3 >/dev/null || die "Python 3.8 or later required."
  printf '%s\n' "$CHANNEL" | grep -Eq '^v[0-9][0-9A-Za-z._-]*$' || die "Invalid tag."
fi

printf '%s\n' "4AllPass install"
printf '%s\n' "Channel ${CHANNEL} · GitHub ${REPO}"
printf '%s\n' "Alpha. Not notarized. SHA-256 is not GitHub-account security."
printf '%s\n' "Vault folders are never deleted."

json=$(curl -fsSL "$API") || die "Could not load GitHub release tag ${CHANNEL}."

# Must end with the suffix so *.pkg.sha256 is not picked as the installer.
url=$(pick_asset_url "$json" "$suffix") || die "No matching verified release asset. Use the direct download for this platform."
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
  work=$(mktemp -d)
  trap 'rm -rf "$work"' EXIT
  mv "$tmp" "$work/$asset" || { rm -f "$tmp"; exit 1; }
  /usr/sbin/spctl --assess --type install "$work/$asset" || die "macOS did not approve this installer. Stopping."
  /usr/sbin/pkgutil --expand-full "$work/$asset" "$work/expanded"
  python3 -I - "$work/expanded" "$dest" "$arch" "$work/$asset" "$got" <<'PY'
import hashlib, os, subprocess, sys, tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

expanded, app = map(Path, sys.argv[1:3])
arch = sys.argv[3]
package = Path(sys.argv[4])
if os.geteuid() == 0:
    sys.exit("Use a regular account")
expanded = expanded.resolve(strict=True)
if {p.name for p in expanded.iterdir()} != {"Bom", "PackageInfo", "Payload"}:
    sys.exit("Expected a scriptless component package")
info = ET.parse(expanded / "PackageInfo").getroot()
if (info.get("identifier") != "de.netzwerkpunkt.fourallpass"
        or info.get("install-location") != "/Applications" or info.get("relocatable") != "false"
        or info.find("scripts") is not None):
    sys.exit("Unexpected installation target")
mount = expanded / "Payload"
source = mount / "4AllPass.app"
if app != Path("/Applications/4AllPass.app") or app.parent.resolve() != app.parent:
    sys.exit("Unexpected installation root")
if list(mount.iterdir()) != [source]:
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

idle()
if hashlib.sha256(package.read_bytes()).hexdigest() != sys.argv[5]:
    sys.exit("Installer changed before launch")
if old:
    call("/usr/bin/diff", "-qr", app, backup)
elif os.path.lexists(app):
    sys.exit("Installation changed during staging")
call("/usr/bin/open", "-W", "-n", "-a", "/System/Library/CoreServices/Installer.app", package)
verify(app)
call("/usr/bin/diff", "-qr", source, app)
print("Verified", app, "without starting it. Vault location unchanged.")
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
