import assert from "node:assert/strict";
import { test } from "node:test";

import {
  AccessClientError,
  DEFAULT_BROKER_URL,
  GitHub,
  assertLoopbackUrl,
  fourAllPass,
  redactGrant,
  redactSecrets,
} from "../src/index.ts";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("loopback URLs are accepted; remote URLs are not", () => {
  assert.equal(assertLoopbackUrl("http://127.0.0.1:8788").hostname, "127.0.0.1");
  assert.equal(assertLoopbackUrl("http://localhost:8787").hostname, "127.0.0.1");
  assert.equal(assertLoopbackUrl("http://localhost:8787").origin, "http://127.0.0.1:8787");
  assert.throws(
    () => fourAllPass({ token: "tok", url: "https://api.4allpass.example" }),
    (error: unknown) => error instanceof AccessClientError && error.code === "not_loopback",
  );
  assert.throws(
    () => fourAllPass({ token: "tok", url: "http://192.168.1.9:8788" }),
    (error: unknown) => error instanceof AccessClientError && error.code === "not_loopback",
  );
});

test("missing pairing token fails before fetch", async () => {
  const previous = process.env.FOURALLPASS_BROKER_TOKEN;
  delete process.env.FOURALLPASS_BROKER_TOKEN;
  try {
    let called = 0;
    const client = fourAllPass({
      url: DEFAULT_BROKER_URL,
      fetch: async () => {
        called += 1;
        return jsonResponse(200, { status: "denied", reason: "malformed_request" });
      },
    });
    await assert.rejects(
      client.request({ provider: GitHub.provider, capability: GitHub.repositoryRead, ttl: 15 }),
      (error: unknown) => error instanceof AccessClientError && error.code === "missing_token",
    );
    assert.equal(called, 0);
  } finally {
    if (previous === undefined) delete process.env.FOURALLPASS_BROKER_TOKEN;
    else process.env.FOURALLPASS_BROKER_TOKEN = previous;
  }
});

test("request POSTs JSON with Bearer and no Origin", async () => {
  let seen: { url: string; init: RequestInit } | undefined;
  const client = fourAllPass({
    token: "pairing-token-test",
    url: DEFAULT_BROKER_URL,
    application: "n8n",
    fetch: async (url, init) => {
      seen = { url: String(url), init: init ?? {} };
      return jsonResponse(200, {
        status: "approved",
        access_token: "ghp_demo-not-a-real-key",
        expires_in: 15,
      });
    },
  });
  const result = await client.request({
    provider: GitHub.provider,
    capability: GitHub.repositoryRead,
    ttl: 15,
  });
  assert.deepEqual(result, { status: "denied", reason: "handoff_unavailable" });
  assert.equal(JSON.stringify(result).includes("ghp_"), false);
  assert.equal(seen?.url, "http://127.0.0.1:8788/v1/access/request");
  const headers = new Headers(seen?.init.headers);
  assert.equal(headers.get("Authorization"), "Bearer pairing-token-test");
  assert.equal(headers.get("Content-Type"), "application/json");
  assert.equal(headers.get("Origin"), null);
  assert.equal(seen?.init.method, "POST");
  const body = JSON.parse(String(seen?.init.body)) as Record<string, unknown>;
  assert.deepEqual(body, {
    application: "n8n",
    provider: "GitHub",
    credential: "personal",
    scope: ["repository.read"],
    ttl: 15,
    handoff: "mediated",
  });
});

test("mediated handoff is sent as asked, not rewritten to raw_secret", async () => {
  let body: Record<string, unknown> | undefined;
  const client = fourAllPass({
    token: "pairing-token-test",
    url: DEFAULT_BROKER_URL,
    fetch: async (_url, init) => {
      body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return jsonResponse(200, { status: "denied", reason: "handoff_unavailable" });
    },
  });
  const result = await client.request({
    provider: GitHub.provider,
    capability: GitHub.repositoryRead,
    ttl: 15,
    handoff: "mediated",
  });
  assert.equal(body?.handoff, "mediated");
  assert.deepEqual(result, { status: "denied", reason: "handoff_unavailable" });
});

test("denied is a result, not a thrown secret", async () => {
  const client = fourAllPass({
    token: "pairing-token-test",
    url: DEFAULT_BROKER_URL,
    fetch: async () =>
      jsonResponse(200, { status: "denied", reason: "application_not_allowed" }),
  });
  const result = await client.request({
    provider: GitHub.provider,
    capability: GitHub.repositoryRead,
    ttl: 15,
    application: "malicious-agent",
  });
  assert.deepEqual(result, { status: "denied", reason: "application_not_allowed" });
  await assert.rejects(
    client.requestOrThrow({
      provider: GitHub.provider,
      capability: GitHub.repositoryDelete,
      ttl: 15,
    }),
    (error: unknown) =>
      error instanceof AccessClientError &&
      error.code === "denied" &&
      !error.message.includes("ghp_"),
  );
});

test("HTTP 403 (browser Origin on grant path) is denied, not a token leak", async () => {
  const client = fourAllPass({
    token: "pairing-token-test",
    url: DEFAULT_BROKER_URL,
    fetch: async () => jsonResponse(403, { status: "denied", reason: "malformed_request" }),
  });
  const result = await client.request({
    provider: GitHub.provider,
    capability: GitHub.repositoryRead,
    ttl: 15,
  });
  assert.equal(result.status, "denied");
});

test("redactGrant never includes the secret; error strings strip ghp_", () => {
  const shown = redactGrant({
    status: "approved",
    accessToken: "ghp_demo-not-a-real-key",
    expiresIn: 12,
  });
  assert.equal(shown.status, "approved");
  assert.equal(shown.access_token, "(redacted in this client)");
  assert.equal(JSON.stringify(shown).includes("ghp_"), false);
  const text = redactSecrets('boom {"access_token":"ghp_live-secret"}', ["ghp_live-secret"]);
  assert.equal(text.includes("ghp_live-secret"), false);
  assert.equal(text.includes("ghp_"), false);
});

test("capability list maps to scope; empty provider is refused", async () => {
  let body: Record<string, unknown> | undefined;
  const client = fourAllPass({
    token: "pairing-token-test",
    url: DEFAULT_BROKER_URL,
    fetch: async (_url, init) => {
      body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return jsonResponse(200, { status: "denied", reason: "scope_not_permitted" });
    },
  });
  await client.request({
    provider: GitHub.provider,
    capabilities: [GitHub.repositoryRead, GitHub.issueRead],
    ttl: 60,
  });
  assert.deepEqual(body?.scope, ["repository.read", "issue.read"]);
  await assert.rejects(
    client.request({ provider: "  ", capability: GitHub.repositoryRead, ttl: 15 }),
    (error: unknown) => error instanceof AccessClientError && error.code === "malformed_request",
  );
});

test("untrusted denial reasons and transport errors never become tool output", async () => {
  const synthetic = "synthetic-credential-do-not-return";
  const input = { provider: "GitHub", capability: "repository.read", ttl: 15 };
  const denied = fourAllPass({ token: "dummy-pairing", fetch: async () => jsonResponse(200, {status:"denied",reason:synthetic}) });
  assert.deepEqual(await denied.request(input), {status:"denied",reason:"denied"});
  const broken = fourAllPass({ token: "dummy-pairing", fetch: async () => {throw new Error(synthetic);} });
  await assert.rejects(broken.request(input), (error: unknown) => error instanceof AccessClientError && error.code === "network" && !error.message.includes(synthetic));
});

test("work_id belongs only to the explicit request, without retry or response echo", async () => {
  const bodies: Record<string, unknown>[] = [];
  const work = "tw-" + "0123456789abcdef".repeat(2);
  const input = { provider: "GitHub", capability: "repository.read", ttl: 15 };
  const client = fourAllPass({
    token: "synthetic",
    fetch: async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return jsonResponse(200, {
        status: "denied", reason: "handoff_unavailable", work_id: "tw-" + "f".repeat(32),
      });
    },
  });
  assert.equal(bodies.length, 0);
  const result = await client.request({ ...input, work_id: work });
  assert.deepEqual(result, { status: "denied", reason: "handoff_unavailable" });
  assert.equal(bodies.length, 1);
  await client.request(input);
  assert.equal(bodies.length, 2);
  assert.equal(Object.hasOwn(bodies[1]!, "work_id"), false);
  assert.deepEqual(bodies[0], { ...bodies[1], work_id: work });

  for (const bad of [null, 42, [work], "", work.toUpperCase(), work + "\n", work.slice(1)]) {
    await assert.rejects(
      client.request({ ...input, work_id: bad as string }),
      (e: unknown) => e instanceof AccessClientError && e.code === "malformed_request",
    );
  }
  assert.equal(bodies.length, 2);
});
