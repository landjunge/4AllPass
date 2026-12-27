import assert from "node:assert/strict";
import { test } from "node:test";
import { personalPreview } from "./family-cleanup.ts";
import { emptyDraft, type VaultEntry } from "../../lib/entries.ts";
const session={vaultId:"own"};
const scope={owner:"me",vault:"own",account:"account-a"};
const owner=async()=>"me";
test("no preview when locked, unselected, foreign or revoked during lookup",async()=>{
  assert.equal(await personalPreview(session,[],()=>false,async()=>assert.fail(),owner),null);
  for(const other of [null,{...scope,vault:"foreign"},{...scope,owner:"other"},{...scope,account:"b"}]){
    let count=0;
    assert.equal(await personalPreview(session,[],()=>true,async()=>count++ ? other : scope,owner),null);
  }
  let unlocked=true;
  assert.equal(await personalPreview(session,[],()=>unlocked,async()=>{unlocked=false;return scope},owner),null);
  assert.equal(await personalPreview(session,[],()=>true,async()=>scope,async()=>"another"),null);
});
test("no entry is sent and no password is read for a local preview",async()=>{
  const entry={...emptyDraft(), id:"a",updatedAt:"2020-01-01T00:00:00Z",get password(){throw new Error("forbidden")}} as VaultEntry;
  const result=await personalPreview(session,[entry],()=>true,async(...args)=>{assert.equal(args.length,0);return scope},owner);
  assert.equal(result?.preview.summary.stale,1);
});
