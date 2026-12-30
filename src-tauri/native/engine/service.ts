import {api, ApiError} from "../../../frontend/src/lib/api"
import * as session from "../../../frontend/src/lib/vault-session"
import {readActiveVaultId,writeActiveVaultId} from "../../../frontend/src/lib/active-vault"
import {emptyDraft,generatePassword,newEntryId,wipeVaultEntry,type VaultEntry} from "../../../frontend/src/lib/entries"
import * as items from "../../../frontend/src/services/vault/entries"
import {captureVaultLiveness} from "../../../frontend/src/lib/vault-liveness"
import {buildBackupPackage,serializeBackupPackage,restoreBackup,readPortableBackup,assertCopyAllowed,allowedCopyIds,parseBackupPackage} from "../../../frontend/src/lib/backup"
import {entriesFromBrowserLogins,parsePlaintextExport} from "../../../frontend/src/lib/import"
import {buildSharePackage,openSharePackage} from "../../../frontend/src/lib/share"
import {decodeVaultSnapshot} from "@4allpass/crypto"
declare function rememberAccount(password: string): void
declare function sameAccount(password: string): boolean
import {totpFromBase32,totpRemaining} from "../../../frontend/src/lib/totp"
import {installDesktopCache} from "../../../frontend/src/lib/snapshot-cache"
import type {WireVaultSnapshot} from "@4allpass/crypto"
const cacheKey=(id:string,legacy=false)=>"4allpass.cache."+(legacy?"legacy.":"live.")+id
function read(id:string,legacy=false){
  const wire=JSON.parse(localStorage.getItem(cacheKey(id,legacy))??"null")
  if(wire && wire.vaultId!==id)throw Error()
  return wire
}
function write(id:string,v:WireVaultSnapshot,legacy=false) {
  if(v.vaultId!==id)throw Error()
  localStorage.setItem(cacheKey(id,legacy),JSON.stringify(v))
}
installDesktopCache({
  async load(id){return read(id)},async save(id,v){write(id,v)},
  async remove(id,keepLegacy=false){localStorage.removeItem(cacheKey(id));if(!keepLegacy)localStorage.removeItem(cacheKey(id,true))},
  async loadLegacyBackup(id){return read(id,true)},async saveLegacyBackup(id,v){write(id,v,true)},
  async removeLegacyBackup(id){localStorage.removeItem(cacheKey(id,true))}
})
import {normalizeStorageOrigin,readStorageOrigin,writeStorageOrigin} from "../../../frontend/src/lib/storage-origin"
import {restoreEntry} from "../../../frontend/src/lib/entry-restore"
import {openHistoricSnapshot,assertHistoricSelection,type HistoricSelection} from "../../../frontend/src/lib/historic-snapshot"
import {decryptVaultEntries} from "../../../frontend/src/lib/pull-other-vault"
import {findDuplicateKeyEntry} from "../../../frontend/src/services/vault/duplicates"
import {loadPin} from "../../../frontend/src/lib/revision-pin"
import {mergeImport} from "../../../frontend/src/services/vault/importFile"
let browserPending=false
let pendingSource=""
let recovery:session.HeadRecovery|null=null
let historic:HistoricSelection|null=null
let vault:session.UnlockedVault|null=null
let pending:VaultEntry[]=[]
let epoch=0
let kit=false
let ids:string[]=[]
let authenticated=false
let localAccount=false
function clearPending() {
  pendingSource=""
  browserPending=false
  pending.forEach(wipeVaultEntry)
  pending=[]
}
function close() {
  recovery=null
  historic=null
  epoch++
  session.lock(vault)
  vault=null
  clearPending()
  kit=false
}
function row(e:VaultEntry) {
  return {id:e.id,title:e.title,kind:e.kind,favorite:e.favorite,deleted:!!e.deletedAt,expiresAt:e.purgeAfter?Date.parse(e.purgeAfter):undefined}
}
function present(extra:object={}) {
  return {authenticated,ids,localAccount,cleanupPending:api.cleanupUnconfirmed(),selected:vault?.vaultId??readActiveVaultId(),open:!!vault&&!kit,
    revision:vault?.revision,keyGeneration:vault?.vaultKeyVersion,rows:!kit&&vault?vault.entries.map(row):[],...extra}
}
async function run(op:string, p:Record<string,string>) {
  if(op==="endpoint"&&!authenticated){
    const origin=normalizeStorageOrigin(p.origin)
    writeStorageOrigin(origin)
    if((localStorage.getItem("4allpass.storage-origin")??"")!==origin)throw Error()
    return present({endpoint:origin})
  }
  if(op==="lock"){close();return present()}
  if((localStorage.getItem("4allpass.storage-origin")??"")!==(readStorageOrigin()??""))throw Error()
  if(op==="health"){
    const health=await api.health()
    const healthy=health.status==="ok" && health.database===true && health.redis!==false
    // A reachable database says nothing about the session or the open revision.
    if(!authenticated || !healthy)return present({healthy})
    try{
      const list=await api.listVaults()
      const current=vault && list.find(item=>item.vaultId===vault?.vaultId)
      const connection=!vault ? "signedIn" : current?.activeRevision===vault.revision
        && current.activeVaultKeyVersion===vault.vaultKeyVersion ? "current" : "different"
      return present({healthy,connection})
    }catch(error){
      return present({healthy,connection:error instanceof ApiError && error.status===401 ? "expired" : "unverified"})
    }
  }
  if(op==="logout"){close();rememberAccount("");ids=[];authenticated=false;await api.logout();return present()}
  if(op==="login"||op==="register"||op==="localSession"){
    if(authenticated)throw Error()
    if(op==="localSession"){
      if(readStorageOrigin())throw Error()
      await api.localSession()
    }else await api[op](p.email,p.password)
    try{
      ids=(await api.listVaults()).map(x=>x.vaultId)
      rememberAccount(op==="localSession"?"":p.password.trim())
      localAccount=op==="localSession"
      authenticated=true
      return present()
    } catch(e){await api.logout();throw e}
  }
  if(!authenticated)throw Error()
  if(!vault&&["vaultBin","moveVault","restoreVault","purgeVault","emptyVaults"].includes(op)){
    const password=localAccount?"":p.accountPassword
    if(op!=="vaultBin"&&!localAccount&&!password)throw Error()
    if(op==="moveVault"){
      if(!ids.includes(p.id))throw Error()
      const current=await api.getVault(p.id)
      if(!current.activeRevision||current.vaultId!==p.id)throw Error()
      await api.trashVault(p.id,current.activeRevision,password)
    }
    if(op==="emptyVaults"){
      const rows=JSON.parse(p.rows)
      await api.emptyVaultTrash(rows,password)
    }
    if(op==="restoreVault"||op==="purgeVault"){
      if(!p.id||!p.ticket)throw Error()
      await api.decideVault(p.id,p.ticket,op==="restoreVault"?"restore":"purge",password)
    }
    ids=(await api.listVaults()).map(x=>x.vaultId)
    return present({bin:await api.listTrashedVaults(),localAccount})
  }
  if(op==="ack"&&kit){kit=false;return present()}
  if(kit)throw Error()
  if(op!=="restoreHead"&&op!=="health")recovery=null
  if(!vault&&ids.includes(p.id)&&op==="findHead"){
    const live=captureVaultLiveness(p.id,()=>epoch,()=>!vault&&ids.includes(p.id)?p.id:null)
    const found=await session.findRecoverableRevision(p.id,p.master,live)
    if(!found)throw Error()
    const count=found.entries.length
    found.entries.forEach(wipeVaultEntry)
    found.entries=[]
    const head=await api.getVault(p.id)
    const pin=loadPin(p.id)
    if(found.revision>=found.brokenRevision||head.activeRevision!==found.brokenRevision||
       head.activeVaultKeyVersion!==found.vaultKeyVersion||
       (pin&&(pin.revision>found.brokenRevision||pin.vaultKeyVersion>found.vaultKeyVersion)))throw Error()
    recovery=found
    return present({candidate:found.revision,broken:found.brokenRevision,count})
  }
  if(op==="restoreHead"){
    const chosen=recovery
    recovery=null
    if(vault||!chosen||!ids.includes(p.id)||chosen.vaultId!==p.id||
       String(chosen.revision)!==p.candidate||String(chosen.brokenRevision)!==p.broken)throw Error()
    const live=captureVaultLiveness(p.id,()=>epoch,()=>!vault&&ids.includes(p.id)?p.id:null)
    const head=await api.getVault(p.id)
    live.assertLive()
    if(head.activeRevision!==chosen.brokenRevision||head.activeVaultKeyVersion!==chosen.vaultKeyVersion)throw Error()
    vault=await session.restoreRecoveredRevision(p.id,p.master,chosen,live)
    if(session.isLegacyVault(vault)){close();throw new ApiError(428,{})}
    writeActiveVaultId(p.id)
    return present()
  }
  if((op==="create"||op==="recover") && sameAccount(p.master.trim()))throw new ApiError(422,{})
  if(op==="create"&&!vault){
    const made=await session.createVault(p.master)
    // Persist only the identifier returned by this creation, independent of the live session.
    const createdId=made.vault.vaultId
    vault=made.vault
    ids.push(createdId)
    writeActiveVaultId(createdId)
    kit=true
    return present({kit:made.recoveryKey})
  }
  if((op==="unlock"||op==="recover")&&!vault&&ids.includes(p.id)){
    if(op==="unlock")vault=await session.unlockWithMasterPassword(p.id,p.master,true)
    else{
      const current=await session.unlockWithRecoveryKey(p.id,p.key,true)
      if(session.isLegacyVault(current)){session.lock(current);throw new ApiError(428,{})}
      try{vault=await session.setMasterPasswordAfterRecovery(current,{newMasterPassword:p.master,recoveryKeyText:p.key})}
      catch(e){session.lock(current);throw e}
    }
    if(session.isLegacyVault(vault)){close();throw new ApiError(428,{})}
    writeActiveVaultId(p.id)
    return present()
  }
  if(!vault)throw Error()
  const current=vault
  const live=captureVaultLiveness(current,()=>epoch,()=>vault)
  const entries=current.entries
  const entry=entries.find(x=>x.id===p.id)
  async function commit(next:VaultEntry[],purgePassword?:string){
    const updated=await session.commitEntries(current,next,live,purgePassword,{
      ...(op==="restore"?{restoreId:p.id}:op==="trash"?{trashIds:[p.id]}:{}),
      confirmAccount:async()=>localAccount?"":p.accountPassword??"",
      history:async generation=>{
        const secret=p["history"+generation]??p.history
        if(!secret)throw new ApiError(428,{})
        return {method:(p["method"+generation]??p.historyMethod)==="recovery"?"recovery":"master",secret}
      },
    })
    live.assertLive()
    vault=updated
    return present()
  }
  switch(op) {
    case "purgeAll":
      return commit(items.activeEntries(entries),localAccount?"":p.accountPassword??"")
    case "sweep":{
      const active=await api.getVault(current.vaultId)
      live.assertLive()
      if(active.vaultId!==current.vaultId || (active.activeRevision??0)<=current.revision)return present({noChange:true})
      close()
      return present()
    }
    case "demo":{
      const next=items.withAutofillDemoEntry(entries)
      return next===entries?present():commit(next)
    }
    case "devices":return present({devices:(await api.listDevices(current.vaultId)).map(x=>({id:x.deviceId,label:x.label,revoked:!!x.revokedAt}))})
    case "revoke":
      vault=await session.revokeDevice(current,p.id,live)
      return present()
    case "replaceKit":
    case "rotateKit":{
      const result=op==="replaceKit"?await session.replaceTrustedRecoveryKey(current,p.key,live):
        await session.rotateCompromisedRecovery(current,{masterPassword:p.master,previousRecoveryKeyText:p.key||undefined,liveness:live})
      vault=result.vault;kit=true
      return present({kit:result.recoveryKey})
    }
    case "totp":{
      if(!p.secret)throw Error()
      const now=Date.now()/1000
      return present({generated:await totpFromBase32(p.secret,now),remaining:totpRemaining(now)})
    }
    case "history":return present({revisions:await api.listRevisions(current.vaultId)})
    case "inspectRevision":{
      historic=null
      const snapshot=decodeVaultSnapshot(await api.getRevision(current.vaultId,Number(p.revision)))
      if(snapshot.revision!==Number(p.revision))throw Error()
      const opened=openHistoricSnapshot(snapshot,current)
      try{
        historic={vaultId:current.vaultId,revision:snapshot.revision,vaultKeyVersion:snapshot.vaultKeyVersion,manifestDigest:opened.manifestDigest}
        return present({inspected:snapshot.revision,past:opened.entries.map(row)})
      }finally{opened.entries.forEach(wipeVaultEntry)}
    }
    case "restoreItem":{
      if(!historic || historic.revision!==Number(p.revision))throw Error()
      const updated=await restoreEntry({current,selection:historic,entryId:p.id,liveness:live})
      if(!updated)throw Error()
      vault=updated;historic=null
      return present()
    }
    case "historic":{
      const wire=await api.getRevision(current.vaultId,Number(p.revision))
      if(!historic || historic.revision!==Number(p.revision))throw Error()
      const snapshot=decodeVaultSnapshot(wire)
      assertHistoricSelection(snapshot,historic,current.vaultId)
      const records=session.openHistoricEntries(snapshot,current)
      try{
        // A historical trash flag is never a new deletion order. Preserve
        // today's version of that entry, including any current pending state.
        const oldTrash=new Set(records.filter(e=>e.deletedAt).map(e=>e.id))
        const keep=entries.filter(e=>e.deletedAt||oldTrash.has(e.id))
        const protectedIds=new Set(keep.map(e=>e.id))
        return await commit([...records.filter(e=>!e.deletedAt&&!protectedIds.has(e.id)),...keep])
      }finally{records.forEach(wipeVaultEntry);historic=null}
    }
    case "backup":return present({file:serializeBackupPackage(await buildBackupPackage(current))})
    case "restoreBackup":{
      const next=await restoreBackup({current,text:p.file,liveness:live})
      live.assertLive()
      if(!next)throw Error()
      vault=next; return present()
    }
    case "copyBackup":{
      clearPending()
      const {snapshot}=parseBackupPackage(p.file)
      const permitted=await allowedCopyIds(snapshot.vaultId,snapshot.entries.map(e=>e.id))
      live.assertLive()
      const source=readPortableBackup(p.file,p.method==="recovery"?"recovery":"master",p.key)
      pendingSource=snapshot.vaultId
      pending=source.filter(e=>!e.deletedAt&&permitted.has(e.id))
      source.filter(e=>e.deletedAt||!permitted.has(e.id)).forEach(wipeVaultEntry)
      if(!pending.length)throw Error()
      return present({preview:pending.map(row)})
    }
    case "otherVault":{
      if(!ids.includes(p.source)||p.source===current.vaultId)throw Error()
      clearPending()
      pending=items.activeEntries(await decryptVaultEntries(p.source,p.master))
      pendingSource=p.source
      return present({preview:pending.map(row)})
    }
    case "browser-preview":{
      clearPending()
      const {rows,skipped}=JSON.parse(p.file)
      if(!Array.isArray(rows)||(skipped!==null&&(!Number.isSafeInteger(skipped)||skipped<0)))throw Error()
      pending=entriesFromBrowserLogins(rows)
      browserPending=true
      return present({preview:pending.map(row),incomplete:skipped===null,skipped:(skipped??0)+rows.length-pending.length})
    }
    case "preview":
      clearPending()
      pending=p.key?openSharePackage(p.file,p.key):parsePlaintextExport(p.file).entries
      return present({preview:pending.map(row)})
    case "cancel":clearPending();return present()
    case "import":{
      if(!pending.length)throw Error()
      const selected=new Set<string>(JSON.parse(p.selected??"[]"))
      const incoming=pending.filter(x=>selected.has(x.id))
      if(!incoming.length)throw Error()
      if(pendingSource)await assertCopyAllowed(pendingSource,incoming.map(e=>e.id))
      live.assertLive()
      const chosen=incoming.map(x=>({...x,id:newEntryId()}))
      let next:VaultEntry[]
      try{next=browserPending?mergeImport(entries,chosen,"browser"):[...entries,...chosen]}
      catch{throw new ApiError(409,{})}
      const result=await commit(next)
      clearPending();return result
    }
    case "generate":return present({generated:generatePassword()})
    case "save":{
      if(p.id&&!entry||entry?.deletedAt||!["web","api","sftp"].includes(p.kind)||!p.title.trim())throw Error()
      const draft=emptyDraft(p.kind as VaultEntry["kind"])
      for(const field of Object.keys(draft) as (keyof typeof draft)[]){
        const value=p[field]??entry?.[field]
        if(typeof value===typeof draft[field])Object.assign(draft,{[field]:value})
      }
      if(draft.kind==="api" && entry && draft.provider!==entry.provider){
        if(!draft.password||draft.password===entry.password)throw new ApiError(422,{})
        draft.usedBy=[]
        draft.providerId=""
        draft.url=""
        draft.capabilities=""
      }
      if(draft.kind==="api" && findDuplicateKeyEntry(entries.filter(x=>x.id!==entry?.id),draft.provider,draft.account,draft.password))throw new ApiError(409,{})
      return commit(items.upsertDraft(entries,draft,entry?.id??null))
    }
  }
  if(!entry)throw Error()
  if(op==="restore"&&entry.deletedAt)return commit(items.restoreEntryFromTrashById(entries,p.id))
  if(op==="purge"&&entry.deletedAt)return commit(items.purgeTrashedEntryById(entries,p.id),localAccount?"":p.accountPassword??"")
  if(entry.deletedAt)throw Error()
  switch(op){
    case "favorite":return commit(entries.map(x=>x===entry?{...x,favorite:!x.favorite,updatedAt:new Date().toISOString()}:x))
    case "trash":return commit(items.softDeleteEntryById(entries,p.id))
    case "edit":return present({draft:Object.fromEntries(Object.entries(entry).filter(([,v])=>typeof v==="string"))})
    case "share":{
      const built=buildSharePackage([entry])
      return present({file:built.json,shareKey:built.shareKey})
    }
  }
  throw Error()
}
export function perform(op:string,data:string,reply:(json:string)=>void){
  run(op,JSON.parse(data)).then(value=>reply(JSON.stringify(value)),e=>{
    reply(JSON.stringify({error:e instanceof ApiError?e.status:0}))
  })
}
