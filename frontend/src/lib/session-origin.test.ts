import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { clearTestStorage } from "./test-storage-shim.ts";
import { api, getToken, setToken } from "./api.ts";
import { changeStorageOrigin, readStorageOrigin, writeStorageOrigin } from "./storage-origin.ts";

const first = "https://first.example";
const second = "https://second.example";
const original = globalThis.fetch;

function start() {
  Object.defineProperty(globalThis, "window", { value: {}, configurable: true });
  writeStorageOrigin(first);
  setToken("fixture-only");
}

afterEach(() => {
  globalThis.fetch = original;
  setToken(null);
  clearTestStorage();
  Reflect.deleteProperty(globalThis, "window");
});

test("logout stays at the old server until confirmation", async () => {
  start();
  const calls: string[] = [];
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    calls.push(url);
    assert.equal(init?.redirect, "error");
    const hasSession = new Headers(init?.headers).has("Authorization");
    assert.equal(hasSession, url.startsWith(first + "/"));
    if (hasSession) assert.equal(readStorageOrigin(), first);
    return hasSession ? new Response(null, { status: 204 }) : Response.json({detail:"signed out"}, {status:401});
  };
  await changeStorageOrigin(second, api.logout);
  assert.equal(getToken(), null);
  await assert.rejects(api.me(), /signed out/);
  assert.deepEqual(calls, [first + "/api/v1/auth/logout", second + "/api/v1/auth/me"]);
});

test("unconfirmed logout keeps old target without retry", async () => {
  start();
  let requests = 0;
  globalThis.fetch = async () => {
    requests++;
    throw new TypeError("offline");
  };
  await assert.rejects(changeStorageOrigin(second, api.logout), /offline/);
  assert.equal(requests, 1);
  assert.equal(readStorageOrigin(), first);
});

test("changed setting cannot retarget active requests or logout", async () => {
  start();
  writeStorageOrigin(second);
  const calls: string[] = [];
  globalThis.fetch = async (input) => {
    calls.push(String(input));
    return new Response(null, {status:204});
  };
  assert.equal(getToken(), null);
  await assert.rejects(api.me(), /origin changed/);
  await api.logout();
  assert.deepEqual(calls, [first + "/api/v1/auth/logout"]);
});

test("late sign-in cannot bind to a different target", async () => {
  start();
  setToken(null);
  globalThis.fetch = async () => {
    writeStorageOrigin(second);
    return Response.json({token:"fixture-only"});
  };
  await assert.rejects(api.login("demo@example.invalid", "fixture"), /origin changed/);
  assert.equal(getToken(), null);
});

test("invalid targets do not start logout and legacy unbound values are ignored", async () => {
  start();
  setToken(null);
  writeStorageOrigin(null);
  sessionStorage.setItem("4allpass.session", "legacy-fixture");
  assert.equal(getToken(), null);
  for (const suffix of ["?query", "#fragment", "/path"]) {
    await assert.rejects(changeStorageOrigin(second + suffix, async () => assert.fail()), /path/);
  }
  assert.equal(readStorageOrigin(), null);
});

test("concurrent change during logout is never overwritten", async () => {
  start();
  await assert.rejects(changeStorageOrigin(second, async () => {
    writeStorageOrigin(null);
  }), /origin changed/);
  assert.equal(readStorageOrigin(), null);
});

test("desktop logout uses the original IPC transport after a preference change", async () => {
  start();
  setToken(null);
  writeStorageOrigin(null);
  let count = 0;
  Object.defineProperty(window, "__TAURI_INTERNALS__", { value: {
    invoke: async (name:string, args:{path:string}) => {
      assert.equal(name,"sidecar_http");
      assert.equal(args.path,"/api/v1/auth/logout");
      count++;
      return { status:204, body:"" };
    },
  } });
  setToken("fixture-only");
  writeStorageOrigin(second);
  globalThis.fetch = async () => assert.fail();
  await api.logout();
  assert.equal(count,1);
});

test("restoring a session needs a confirmed account on the same target", async () => {
  start();
  globalThis.fetch = async () => new Response(null, { status: 204 });
  await assert.rejects(api.me(), /Unconfirmed account/);
  const user = {id:"demo", email:"demo@example.invalid", createdAt:"2026-01-01"};
  globalThis.fetch = async () => Response.json(user);
  assert.deepEqual(await api.me(), user);
  globalThis.fetch = async () => { writeStorageOrigin(second); return Response.json(user); };
  await assert.rejects(api.me(), /Session changed/);
});
