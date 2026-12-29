import { readFileSync, writeFileSync } from "node:fs"
import { filmsFor } from "../../../frontend/src/showbox/showbox-family.mjs"
const folder="../../frontend/"
const source=readFileSync(folder+"src/showbox/family-story.mjs","utf8")
const {chapters,guides,labs}=await import("data:text/javascript;base64,"+Buffer.from(source+"\nexport {chapters,guides,labs}").toString("base64"))
const id="4allpass"
const read=name=>JSON.parse(readFileSync(folder+"public/showbox/"+name+".json","utf8"))
const catalog={
  shows:[["Family",...chapters[id]],...guides[id],["Labor",labs[id]]].map(([title,...pairs])=>({title,pairs})),
  films:filmsFor(id),
  help:read("hilfe/4allpass").gruppen.flatMap(group=>group.eintraege),
  news:read("family-news").meldungen,
}
writeFileSync(process.argv[2]+"/Catalog.json",JSON.stringify(catalog))

// Use the same channel, ZIP, media and timing validators. esbuild drops
// the web renderer. Untrusted campaign bytes are data only.
import {build} from "esbuild"
const showbox=readFileSync(folder+"src/showbox/showbox.mjs","utf8")
const bridge=`
globalThis.TextDecoder=class { decode(bytes) { const result=decodeName(Array.from(bytes));if(typeof result!=="string")throw Error();return result } }
export function directory(data) {
  return JSON.stringify([...readZip(data)].map(([name,e])=>({name,method:e.method,crc:e.crc,size:e.size,offset:e.bytes.byteOffset,length:e.bytes.length})))
}
export function check(data,expected,path) {
  const b=new Uint8Array(data)
  return crc32(b)===expected && (!path || mediaSignature(path,b))
}
export function project(raw,side) {
  const project=JSON.parse(raw)
  if(!matches(project.kampagne,ID)||!matches(project.version,VERSION))throw Error()
  return JSON.stringify(validateProject(project,{app:"4allpass",seite:side,kampagne:project.kampagne,version:project.version}))
}
`
await build({stdin:{contents:showbox.replace(/^export /gm,"")+bridge+"\n",loader:"js"},format:"iife",globalName:"Campaign",bundle:true,outfile:process.argv[2]+"/Campaign.js"})
