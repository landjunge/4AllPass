import assert from "node:assert/strict";
import { test } from "node:test";
import {
  entriesForPage,
  entriesForProvider,
  hostnameOf,
  maskUsername,
  publicPicks,
  wipeFillEntry,
} from "../src/match.ts";

test("hostnameOf strips www", () => {
  assert.equal(hostnameOf("https://www.github.com/login"), "github.com");
});

test("entriesForPage keeps www and sibling origins separate", () => {
  const entries = [{ kind: "web", id: "1", title: "GitHub", username: "ada", password: "x", url: "https://github.com" }];
  assert.equal(entriesForPage(entries, "https://www.github.com/login").length, 0);
  assert.equal(entriesForPage(entries, "https://foo.github.com/login").length, 0);
});

test("entriesForPage rejects encoded-dot and lookalike hosts", () => {
  const entries = [{ kind: "web", id: "1", title: "GitHub", username: "ada", password: "x", url: "https://github.com" }];
  assert.deepEqual(entriesForPage(entries, "https://github.com%2eevil.com/login"), []);
  assert.deepEqual(entriesForPage(entries, "https://github.com.evil.com/login"), []);
  assert.deepEqual(entriesForPage(entries, "https://evilgithub.com/login"), []);
  assert.deepEqual(entriesForPage(entries, "https://github.com.evil.test/login"), []);
});

test("entriesForPage matches host and ignores unrelated", () => {
  const entries = [
    { kind: "web", id: "1", title: "GitHub", username: "ada", password: "x", url: "https://github.com/login" },
    { kind: "web", id: "2", title: "Bank", username: "ada", password: "y", url: "https://bank.example" },
  ];
  const hits = entriesForPage(entries, "https://github.com/session");
  assert.deepEqual(
    hits.map((entry) => entry.id),
    ["1"],
  );
});

test("entriesForPage does not match on title and rejects lookalike hosts", () => {
  const entries = [
    { kind: "web", id: "1", title: "github.com", username: "ada", password: "x", url: "" },
    { kind: "web", id: "2", title: "GitHub", username: "ada", password: "y", url: "https://github.com" },
  ];
  assert.deepEqual(
    entriesForPage(entries, "https://github.com/login").map((entry) => entry.id),
    ["2"],
  );
  assert.deepEqual(entriesForPage(entries, "https://github.com.evil.test"), []);
  assert.deepEqual(entriesForPage(entries, "https://notgithub.com"), []);
});

test("entriesForPage rejects subdomains of the saved host", () => {
  const entries = [{ kind: "web", id: "1", title: "Ex", username: "ada", password: "x", url: "https://example.com" }];
  assert.equal(entriesForPage(entries, "https://app.example.com/login").length, 0);
});

test("hostnameOf ignores userinfo (github.com@evil.com is evil.com)", () => {
  assert.equal(hostnameOf("https://github.com@evil.com/login"), "evil.com");
  assert.equal(hostnameOf("https://user@github.com/login"), "github.com");
  assert.notEqual(hostnameOf("https://github.com@evil.com/login"), "github.com");
});

test("hostnameOf punycodes IDN homographs, not the latin lookalike", () => {
  assert.equal(hostnameOf("https://g\u0456thub.com/login"), "xn--gthub-n2e.com");
  assert.notEqual(hostnameOf("https://g\u0456thub.com/login"), "github.com");
});

test("hostnameOf strips a trailing DNS dot", () => {
  assert.equal(hostnameOf("https://github.com./login"), "github.com");
});

test("entriesForPage does not fill an HTTPS GitHub entry into HTTP github.com", () => {
  const entries = [{ kind: "web", id: "1", title: "GitHub", username: "ada", password: "x", url: "https://github.com" }];
  assert.deepEqual(entriesForPage(entries, "http://github.com/login"), []);
  assert.equal(entriesForPage(entries, "https://github.com/login").length, 1);
});

test("entriesForPage still fills loopback HTTP (local test-login)", () => {
  const entries = [
    {
      kind: "web", id: "1",
      title: "Demo",
      username: "ada",
      password: "x",
      url: "http://127.0.0.1:8788/test-login.html",
    },
  ];
  assert.equal(entriesForPage(entries, "http://127.0.0.1:8788/test-login.html").length, 1);
});

test("entriesForPage does not suffix-match a shared parent host (github.io)", () => {
  const parent = [{ kind: "web", id: "1", title: "Pages", username: "ada", password: "x", url: "https://github.io" }];
  assert.deepEqual(entriesForPage(parent, "https://evil.github.io/login"), []);
  assert.equal(entriesForPage(parent, "https://github.io/").length, 1);

  const tenant = [
    { kind: "web", id: "2", title: "Mine", username: "ada", password: "x", url: "https://ada.github.io" },
  ];
  assert.equal(entriesForPage(tenant, "https://ada.github.io/app").length, 1);
  assert.deepEqual(entriesForPage(tenant, "https://evil.github.io/login"), []);
});

test("entriesForPage does not fill a GitHub entry on github.com@evil.com", () => {
  const entries = [{ kind: "web", id: "1", title: "GitHub", username: "ada", password: "x", url: "https://github.com" }];
  assert.deepEqual(entriesForPage(entries, "https://github.com@evil.com/login"), []);
  assert.deepEqual(entriesForPage(entries, "https://g\u0456thub.com/login"), []);
  assert.equal(entriesForPage(entries, "https://user@github.com/session").length, 0);
});

test("entriesForPage rejects evilgithub.com and rejects login.github.com", () => {
  const entries = [{ kind: "web", id: "1", title: "GitHub", username: "ada", password: "x", url: "https://github.com" }];
  assert.deepEqual(entriesForPage(entries, "https://evilgithub.com/login"), []);
  assert.equal(entriesForPage(entries, "https://login.github.com/session").length, 0);
});

test("entriesForPage does not suffix-match a TLD-only saved host", () => {
  const entries = [{ kind: "web", id: "1", title: "TLD", username: "ada", password: "x", url: "https://com" }];
  assert.deepEqual(entriesForPage(entries, "https://evilgithub.com/login"), []);
  assert.equal(entriesForPage(entries, "https://com/").length, 1);
});

test("known Microsoft login domain does not match a microsoft.com vault entry", () => {
  const entries = [
    { kind: "web", id: "1", title: "Microsoft", username: "ada@contoso.test", password: "secret", url: "https://account.microsoft.com" },
  ];
  assert.equal(entriesForPage(entries, "https://login.microsoftonline.com/common/oauth2").length, 0);
  assert.deepEqual(entriesForPage(entries, "https://evilmicrosoft.com/login"), []);
});

test("stored providerId does not override a conflicting URL", () => {
  const taggedWrongHost = [
    {
      kind: "web", id: "1",
      title: "MS",
      username: "ada",
      password: "secret",
      url: "https://contoso.example",
      providerId: "microsoft",
    },
  ];
  assert.deepEqual(entriesForPage(taggedWrongHost, "https://login.microsoftonline.com/"), []);

  const taggedPhish = [
    {
      kind: "web", id: "2",
      title: "GitHub",
      username: "ada",
      password: "secret",
      url: "https://evilgithub.com",
      providerId: "github",
    },
  ];
  assert.deepEqual(entriesForPage(taggedPhish, "https://github.com/login"), []);
});

test("URL-less providerId cannot authorize a high-confidence page", () => {
  const tagged = [
    { kind: "web", id: "1", title: "MS", username: "ada", password: "secret", url: "", providerId: "microsoft" },
  ];
  assert.equal(entriesForPage(tagged, "https://login.microsoftonline.com/").length, 0);
});

test("entriesForPage does not treat a one-label host as a suffix of github.com", () => {
  const entries = [{ kind: "web", id: "1", title: "com", username: "ada", password: "x", url: "https://com/" }];
  assert.deepEqual(entriesForPage(entries, "https://github.com/login"), []);
  assert.equal(entriesForPage(entries, "https://com/").length, 1);
});

test("wipeFillEntry clears username, password, and totpSecret", () => {
  const entry = {
    id: "1",
    title: "GitHub",
    username: "ada",
    password: "secret-must-not-linger",
    url: "https://github.com",
    totpSecret: "JBSWY3DPEHPK3PXP",
  };
  wipeFillEntry(entry);
  assert.equal(entry.username, "");
  assert.equal(entry.password, "");
  assert.equal(entry.totpSecret, "");
});

test("maskUsername never returns the raw address; publicPicks drop the password", () => {
  assert.equal(maskUsername("ada@contoso.test"), "a***@contoso.test");
  const picks = publicPicks([
    { id: "1", title: "GitHub", username: "ada@contoso.test", password: "secret-must-not-leak", url: "https://github.com" },
  ]);
  assert.equal(picks[0]?.username, "a***@contoso.test");
  assert.equal(JSON.stringify(picks).includes("secret-must-not-leak"), false);
});

test("entriesForProvider only returns api-kind rows for that provider", () => {
  const entries = [
    {
      id: "web",
      title: "ChatGPT",
      username: "ada",
      password: "account-password",
      url: "https://chatgpt.com",
      kind: "web",
      providerId: "openai",
    },
    {
      id: "api",
      title: "OpenAI prod",
      username: "prod",
      password: "sk-proj-must-not-leak-in-picks",
      url: "https://api.openai.com",
      kind: "api",
      providerId: "openai",
    },
    {
      id: "gh",
      title: "GitHub PAT",
      username: "pat",
      password: "ghp-no",
      url: "https://github.com",
      kind: "api",
      providerId: "github",
    },
  ];
  const hits = entriesForProvider(entries, "openai", "https://api.openai.com/setup");
  assert.deepEqual(
    hits.map((entry) => entry.id),
    ["api"],
  );
  const picks = publicPicks(hits);
  assert.equal(JSON.stringify(picks).includes("sk-proj-must-not-leak-in-picks"), false);
});

test("entriesForProvider does not treat a github.com row tagged openai as OpenAI", () => {
  const tagged = [
    {
      id: "1",
      title: "phish",
      username: "ada",
      password: "secret",
      url: "https://github.com",
      kind: "api",
      providerId: "openai",
    },
  ];
  assert.deepEqual(entriesForProvider(tagged, "openai", "https://api.openai.com"), []);
});

test("exact scheme, host, port and credential class are required", () => {
  const web = { kind: "web", id: "w", title: "", username: "", password: "fixture", url: "https://accounts.example:443/" };
  const api = { ...web, kind: "api", providerId: "openai", password: "sk-proj-fixture", url: "https://api.openai.com" };
  assert.deepEqual(entriesForPage([web], "https://accounts.example/login"), [web]);
  for (const url of ["https://accounts.example:444", "http://accounts.example", "https://www.accounts.example"]) {
    assert.deepEqual(entriesForPage([web], url), []);
  }
  assert.deepEqual(entriesForPage([api], api.url), []);
  assert.deepEqual(entriesForProvider([{...api, password: "sk-ant-fixture"}], "openai", api.url), []);
  assert.deepEqual(entriesForPage([{ ...web, kind: "sftp" }], web.url), []);
  assert.deepEqual(entriesForProvider([api], "openai", "https://platform.openai.com"), []);
  assert.deepEqual(entriesForProvider([api], "openai", "https://api.openai.com:443/setup"), [api]);
});
