#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
out="${1:?output directory required}"
../../node_modules/.bin/esbuild engine/service.ts --bundle --platform=neutral --main-fields=module,main --target=safari15 --format=iife --global-name=VaultService --alias:@tauri-apps/api/core=./engine/transport.ts --banner:js="$(cat engine/platform.js)" --outfile="$out/VaultService.js"
node engine/catalog.mjs "$out"
../../node_modules/.bin/esbuild engine/frames.js --bundle --format=iife --global-name=Scenes --outfile="$out/Scenes.js"
node --input-type=module - "$out" <<'JS'
import fs from "node:fs"
const dir=process.argv[2]
const data=["VaultService.js","Scenes.js","Campaign.js","Catalog.json"].map(file=>{
  const content=fs.readFileSync(dir+"/"+file).toString("base64")
  return 'static let '+file.split('.')[0]+'=Data(base64Encoded:"'+content+'")!'
})
fs.writeFileSync(dir+"/Embedded.swift","import Foundation\nenum Embedded {\n"+data.join("\n")+"\n}\n")
JS
