import assert from "node:assert/strict";
import { test } from "node:test";

import type { Line } from "./copy-mode.ts";
import { createFamilyOpener, mapLockState } from "./family-header.ts";

// Test the real shared normalizer, rather than an invented host vocabulary.
const stateModule = "../../public/networkpunkt/networkpunkt-appbar-state.js";
const { createPeerState } = await import(stateModule);

test("local observations survive the pinned normalizer without claiming vault proof", () => {
  for (const [lockState, expected] of [
    ["UNLOCKED", "confirmed"], ["LOCKED", "confirmed"],
    ["UNLOCKING", "unknown"], ["LOCKING", "unknown"], ["unexpected", "unknown"],
  ]) {
    const binding = { appId: "4allpass", connectionRef: "same-origin-host", peerRef: "4allpass", peerEpoch: "fixture" };
    const peer = createPeerState(binding);
    assert.equal(peer.receive(peer.begin(), { v: 1, ...binding, seq: 1, state: mapLockState(lockState), ttlMs: 10000 }), true);
    assert.equal(peer.snapshot().state, expected);
    assert.equal(peer.snapshot().vault, "unknown");
    assert.equal(peer.snapshot().pulse, false);
  }
});

test("icon and name targets report localized switch failures after a single dispatch", async () => {
  for (const [result, de, en] of [
    ["missing", /Kein Produktziel/, /No product target/],
    ["failed", /fehlgeschlagen/, /switch failed/],
    ["uncertain", /nicht bestätigt/, /not confirmed/],
  ] as const) {
    for (const id of ["kiros", "threaddesk"]) {
      const calls: string[] = [];
      const notices: (Line | null)[] = [];
      const open = createFamilyOpener((line) => notices.push(line), async (target) => {
        calls.push(target);
        return result;
      });
      assert.equal(await open(id), result);
      assert.deepEqual(calls, [id]);
      assert.equal(notices.length, 2);
      assert.equal(notices[0], null);
      assert.match(notices[1]!.de, de);
      assert.match(notices[1]!.en, en);
    }
  }
});

test("native refusals explain the problem without changing the appbar vocabulary", async () => {
  for (const [result, message] of [
    ["permission-required", /Bedienungshilfen/],
    ["bring-to-front", /nach vorn/],
    ["ambiguous", /Mehrere Instanzen/],
  ] as const) {
    const reports: (Line | null)[] = [];
    const open = createFamilyOpener((notice) => reports.push(notice), async () => result);
    assert.equal(await open("threaddesk"), "failed");
    assert.match(reports.at(-1)!.de, message);
  }
});

test("4AllPass selects its actual workspace without calling the broker", async () => {
  let focused = 0;
  let dispatched = 0;
  const open = createFamilyOpener(() => {}, async () => {
    dispatched++;
    return "failed";
  }, () => { focused++; });
  assert.equal(await open("4allpass"), "focused");
  assert.equal(focused, 1);
  assert.equal(dispatched, 0);
});

test("a rejected switch stays uncertain without exposing errors or retrying", async () => {
  let calls = 0;
  const notices: (Line | null)[] = [];
  const open = createFamilyOpener((line) => notices.push(line), async () => {
    calls++;
    throw new Error("private diagnostic");
  });
  assert.equal(await open("kiros"), "uncertain");
  assert.equal(calls, 1);
  assert.match(notices.at(-1)!.en, /not confirmed/);
  assert.doesNotMatch(JSON.stringify(notices), /private diagnostic/);
});

test("self stays local and successful switches clear earlier notices", async () => {
  const calls: string[] = [];
  const notices: (Line | null)[] = [];
  const open = createFamilyOpener((line) => notices.push(line), async (id) => {
    calls.push(id);
    return id === "kiros" ? "failed" : id === "tollgate" ? "opened" : "focused";
  });
  await open("4allpass");
  assert.deepEqual(calls, []);
  await open("kiros");
  assert.ok(notices.at(-1));
  await open("tollgate");
  await open("kirabridge");
  assert.deepEqual(notices.slice(-2), [null, null]);
  assert.deepEqual(calls, ["kiros", "tollgate", "kirabridge"]);
});

test("icon and name share a pending switch for the same product", async () => {
  const pending = Promise.withResolvers<"focused">();
  const calls: string[] = [];
  const open = createFamilyOpener(() => {}, (id) => {
    calls.push(id);
    return pending.promise;
  });

  const icon = open("kiros");
  const name = open("kiros");
  assert.equal(icon, name);
  pending.resolve("focused");
  assert.deepEqual(await Promise.all([icon, name]), ["focused", "focused"]);
  assert.deepEqual(calls, ["kiros"]);
});

test("a late result cannot overwrite the latest switch notice", async () => {
  const pending = Promise.withResolvers<"failed">();
  const notices: (Line | null)[] = [];
  const open = createFamilyOpener((line) => notices.push(line), async (id) =>
    id === "kiros" ? pending.promise : "uncertain");
  const first = open("kiros");
  await open("threaddesk");
  pending.resolve("failed");
  await first;
  assert.match(notices.at(-1)!.en, /not confirmed/);
});

test("browser without a desktop host reports a missing target", async () => {
  const notices: (Line | null)[] = [];
  const open = createFamilyOpener((line) => notices.push(line));
  assert.equal(await open("kiros"), "missing");
  assert.match(notices.at(-1)!.de, /Kein Produktziel/);
});

test("lost native receipt blocks another dispatch across header remounts", async () => {
  const calls: string[] = [];
  const notices: (Line | null)[] = [];
  const report = (line: Line | null) => notices.push(line);
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { __TAURI_INTERNALS__: {
      invoke: async (command: string, args: { target: string }) => {
        calls.push(command + "/" + args.target);
        throw new Error("lost receipt");
      },
    } },
  });
  try {
    assert.equal(await createFamilyOpener(report)("kiros"), "uncertain");
    assert.equal(await createFamilyOpener(report)("threaddesk"), "uncertain");
    assert.deepEqual(calls, ["family_switch/kiros"]);
    assert.match(notices.at(-1)!.de, /nicht bestätigt/);
  } finally {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
