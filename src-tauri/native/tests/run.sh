#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
bash prepare.sh "$out"
python3 tests/campaign.py "$out/campaign.zip"
swiftc Campaign.swift "$out/Embedded.swift" tests/CampaignTests.swift -o "$out/campaign"
"$out/campaign" "$out/campaign.zip"
swiftc Profile.swift Endpoint.swift tests/ProfileTests.swift -o "$out/profile"
"$out/profile"
swiftc Engine.swift Profile.swift Endpoint.swift tests/EngineTests.swift -o "$out/test"
python3 tests/run-core.py "$out"
mkdir -p "$out/swift"
cp -R ../swift/ProductHeader "$out/swift/"
swiftc -parse-as-library -whole-module-optimization -D NATIVE_DESK "$out/Embedded.swift" *.swift ../swift/*.swift tests/DeskTests.swift -o "$out/ui"
"$out/ui"
