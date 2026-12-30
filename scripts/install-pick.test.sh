#!/bin/sh
set -eu
root=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
script="$root/scripts/install.sh"
[ "$(sh "$script" --print-channel)" = v0.1.2-rc.3 ]
fixture="$root/scripts/testdata/release-body-older-dmg.json"
export FOURALLPASS_RELEASE=v0.1.2-rc.4
got=$(sh "$script" --pick-from-json _x64.pkg "$fixture")
[ "$got" = "https://github.com/landjunge/4AllPass/releases/download/v0.1.2-rc.4/4AllPass_0.1.2-rc.4_x64.pkg" ]
for suffix in _aarch64.pkg _x64.dmg _x64.pkg.sha256; do
  if sh "$script" --pick-from-json "$suffix" "$fixture" 2>/dev/null; then exit 1; fi
done
if FOURALLPASS_RELEASE=v0.1.2-rc.3 sh "$script" --pick-from-json _x64.pkg "$fixture" 2>/dev/null; then exit 1; fi
printf '%s\n' 'ok exact tag and Mac architecture, ignores release prose and old formats'
