// JavaScriptCore has no DOM, navigation, network or file access. Only the
// bundled protocol modules execute. Swift supplies these four host primitives.
const checked = x => {if (x == null) throw Error("platform"); return x}
globalThis.TextEncoder = class {
  encode(s = "") { return Uint8Array.from(checked(encodeUTF8(s))) }
}
globalThis.TextDecoder = class {
  decode(x = []) { return checked(decodeUTF8(Array.from(new Uint8Array(x)))) }
}
globalThis.crypto = {
  getRandomValues(x) {
    if (!(x instanceof Uint8Array) || x.length > 65536) throw Error("random")
    const bytes = checked(randomBytesNative(x.length))
    if (bytes.length !== x.length) throw Error("entropy")
    x.set(bytes)
    return x
  }
}
globalThis.window = {__TAURI_INTERNALS__:true}
const sessions = new Map()
globalThis.localStorage = {
  trashKeys() {
    return JSON.parse(checked(nativeStore("4allpass.cache.trash-keys", "")))
  },
  getItem(key) {
    if (key.startsWith("4allpass.session")) return sessions.get(key) ?? null
    return JSON.parse(checked(nativeStore(key, ""))).value ?? null
  },
  setItem(key, value) {
    if (key.startsWith("4allpass.session")) sessions.set(key, value)
    else checked(nativeStore(key, JSON.stringify({value})))
  },
  removeItem(key) {
    if (key.startsWith("4allpass.session")) sessions.delete(key)
    else checked(nativeStore(key, "{}"))
  }
}
globalThis.URL=class {
  constructor(input){Object.assign(this,JSON.parse(checked(nativeURL(input))))}
}
globalThis.crypto.subtle={
  async importKey(format,bytes,algorithm,extractable,uses) {
    if(format!=="raw"||algorithm.name!=="HMAC"||algorithm.hash!=="SHA-1"||extractable||uses.join()!=="sign")throw Error()
    return bytes
  },
  async sign(name,key,input) {
    if(name!=="HMAC")throw Error()
    return Uint8Array.from(checked(nativeTOTP(Array.from(key),Array.from(input)))).buffer
  }
}
globalThis.fetch=async (url,options)=>{
  if(options.redirect!=="error" || options.credentials!=="omit")throw Error()
  const response=JSON.parse(checked(nativeRemote(JSON.stringify({...options,url}))))
  return {status:response.status,text:async()=>response.body}
}
