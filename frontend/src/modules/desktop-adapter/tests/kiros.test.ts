import { test } from "node:test";
import assert from "node:assert/strict";
import { brokerReview } from "../index.ts";

test("the broker resolves a live credential only for a pending native offer", async () => {
  const account = "4allpass:" + "a".repeat(64);
  const old = Object.getOwnPropertyDescriptor(globalThis, "window");
  const calls: string[] = [];
  let offer = "idle";
  let reads = 0;
  const current = () => { reads++; return "synthetic-only"; };
  const invoke = async (name: string, args: Record<string, string>) => {
    calls.push(name);
    if (name === "kiros_offer") {
      assert.deepEqual(args, {account});
      return offer;
    }
    assert.equal(name, "kiros_finish");
    assert.deepEqual(args, {account, id: "17", key: "synthetic-only"});
    return "settled";
  };
  Object.defineProperty(globalThis, "window", {configurable:true, value:{__TAURI_INTERNALS__:{invoke}}});
  try {
    assert.equal(await brokerReview(account, current), "idle");
    offer = "done";
    assert.equal(await brokerReview(account, current), "done");
    offer = "unknown";
    await assert.rejects(brokerReview(account, current));
    assert.equal(reads, 0);
    offer = "17";
    await assert.rejects(brokerReview(account, () => undefined), /locked/);
    assert.ok(calls.every(c => c === "kiros_offer"));
    assert.equal(await brokerReview(account, current), "settled");
    assert.equal(reads, 1);
    assert.equal(calls.filter(c => c === "kiros_finish").length, 1);
  } finally {
    if (old) Object.defineProperty(globalThis, "window", old);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
