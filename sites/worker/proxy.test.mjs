import test from "node:test";
import assert from "node:assert/strict";
import worker from "./proxy.mjs";

const origin = "https://vesta.example";
const upstream = "https://www.vestaww.shop/_vesta_sites_760/";
const env = { VESTA_ORIGIN_KEY: "fixture-key" };
const token = "a".repeat(64);
const req = (path, init) => new Request(origin + path, init);

test("same-origin writes keep the body, origin, CSRF token and only Vesta's session", async (t) => {
  const fakeFetch = t.mock.method(globalThis, "fetch", async (target, init) => {
    assert.equal(String(target), upstream + "api/v1/actions/order?lang=en");
    assert.equal(init.redirect, "manual");
    assert.equal(init.cache, "no-store");
    assert.equal(init.method, "POST");
    assert.deepEqual(Object.fromEntries(init.headers), {
      "content-type": "application/json", cookie: "vesta_session=" + token, origin,
      "x-csrf-token": "demo-csrf", "x-vesta-client-ip": "2001:db8::1", "x-vesta-sites-key": env.VESTA_ORIGIN_KEY,
    });
    assert.equal(await new Response(init.body).text(), '{"order":"fictional"}');
    return Response.json({ accepted: true }, { status: 201 });
  });
  const response = await worker.fetch(req("/api/v1/actions/order?lang=en", {
    method: "POST", body: '{"order":"fictional"}',
    headers: {
      "content-type": "application/json", origin, "x-csrf-token": "demo-csrf",
      cookie: "platform_auth=secret; vesta_session=" + token + "; other=private",
      authorization: "Bearer do-not-forward", "oai-sites-authorization": "do-not-forward",
      "cf-connecting-ip": "2001:0db8::1", "x-forwarded-for": "198.51.100.90",
      "x-vesta-client-ip": "198.51.100.90", "x-vesta-sites-key": "visitor-input",
    },
  }), env);
  assert.equal(fakeFetch.mock.callCount(), 1);
  assert.equal(response.status, 201);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { accepted: true });
});

test("missing and cross-origin writes and malformed paths never contact the origin", async (t) => {
  const fakeFetch = t.mock.method(globalThis, "fetch", () => { throw Error("unexpected call"); });
  for (const headers of [{ origin: "https://unrelated.example" }, {}, { origin: "null" }]) {
    const response = await worker.fetch(req("/api/v1/login", { method: "POST", headers }), env);
    assert.equal(response.status, 403);
    assert.ok((await response.json()).message);
  }
  for (const path of ["//unrelated.example/test", "/assets/a%2fb", "/api/v1/%25path"]) {
    assert.equal((await worker.fetch(req(path), env)).status, 400);
  }
  assert.equal((await worker.fetch(req("/api/v1/me", { method: "PUT" }), env)).status, 405);
  assert.equal(fakeFetch.mock.callCount(), 0);
});

test("PDF and asset bytes stream intact and private attachment metadata survives", async (t) => {
  const bytes = Uint8Array.of(37, 80, 68, 70, 0, 128, 255);
  const fake = t.mock.method(globalThis, "fetch", async (target, init) => {
    assert.equal(init.headers.has("x-vesta-client-ip"), false);
    assert.equal(init.headers.has("cookie"), false);
    return new Response(bytes, { status: 206, headers: {
      "content-type": "application/pdf", "content-disposition": 'attachment; filename="fictional.pdf"',
      "content-range": "bytes 0-6/14", "x-origin-private": "secret", "cache-control": "public",
    } });
  });
  const res = await worker.fetch(req("/api/v1/contracts/C1/download", {
    headers: { "cf-connecting-ip": "127.0.0.999", "x-vesta-client-ip": "192.0.2.2", cookie: "vesta_session=invalid", range: "bytes=0-6" },
  }), env);
  assert.equal(res.status, 206);
  assert.deepEqual(new Uint8Array(await res.arrayBuffer()), bytes);
  assert.equal(res.headers.get("content-disposition"), 'attachment; filename="fictional.pdf"');
  assert.equal(res.headers.get("content-range"), "bytes 0-6/14");
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal(res.headers.has("x-origin-private"), false);
  fake.mock.mockImplementation(() => new Response("export {}", { headers: { "content-type": "application/javascript" } }));
  const asset = await worker.fetch(req("/assets/app.js"), env);
  assert.equal(await asset.text(), "export {}");
  assert.equal(asset.headers.get("content-type"), "application/javascript");
});

test("login and logout set only the host-local secure Vesta cookie", async (t) => {
  const headers = new Headers();
  headers.append("set-cookie", "unrelated=other; Path=/");
  headers.append("set-cookie", "vesta_session=" + token + "; Max-Age=28800; Domain=www.vestaww.shop");
  const fake = t.mock.method(globalThis, "fetch", () => Response.json({}, { headers }));
  const login = await worker.fetch(req("/api/v1/login", { method: "POST", headers: { origin } }), env);
  assert.deepEqual(login.headers.getSetCookie(), ["vesta_session=" + token + "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=28800"]);
  fake.mock.mockImplementation(() => Response.json({}, { headers: { "set-cookie": "vesta_session=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT" } }));
  const logout = await worker.fetch(req("/api/v1/logout", { method: "POST", headers: { origin } }), env);
  assert.deepEqual(logout.headers.getSetCookie(), ["vesta_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Expires=Thu, 01 Jan 1970 00:00:00 GMT"]);
});

test("authenticated app errors survive and redirects can only point within Vesta", async (t) => {
  const fake = t.mock.method(globalThis, "fetch", () => Response.json({ message: "denied" }, { status: 401 }));
  const denied = await worker.fetch(req("/api/v1/me"), env);
  assert.equal(denied.status, 401);
  assert.deepEqual(await denied.json(), { message: "denied" });
  fake.mock.mockImplementation(() => Response.redirect("https://unrelated.example", 302));
  const external = await worker.fetch(req("/"), env);
  assert.equal(external.status, 502);
  assert.equal(external.headers.has("location"), false);
  fake.mock.mockImplementation(() => Response.redirect(upstream + "assets/?lang=en", 301));
  const inner = await worker.fetch(req("/assets"), env);
  assert.equal(inner.status, 301);
  assert.equal(inner.headers.get("location"), "/assets/?lang=en");
  assert.equal(fake.mock.callCount(), 3);
});

test("absent configuration and unreachable origin return bilingual 503, including on HEAD", async (t) => {
  const fake = t.mock.method(globalThis, "fetch", () => { throw Error("private detail"); });
  assert.equal((await worker.fetch(req("/"), {})).status, 503);
  assert.equal(fake.mock.callCount(), 0);
  const result = await worker.fetch(req("/api/v1/me"), env);
  assert.equal(result.status, 503);
  const { message } = await result.json();
  assert.match(message, /服务暂时不可用/);
  assert.match(message, /Service temporarily unavailable/);
  assert.doesNotMatch(message, /private detail/);
  const head = await worker.fetch(req("/", { method: "HEAD" }), env);
  assert.equal(head.status, 503);
  assert.equal(await head.text(), "");
});

test("HTML routing errors never masquerade as successful API responses", async (t) => {
  const fake = t.mock.method(globalThis, "fetch", () => new Response("web error", { status: 403, headers: { "content-type": "text/html" } }));
  assert.equal((await worker.fetch(req("/api/v1/me"), env)).status, 403);
  fake.mock.mockImplementation(() => new Response("<!doctype html>", { headers: { "content-type": "text/html; charset=UTF-8" } }));
  const result = await worker.fetch(req("/api/v1/me"), env);
  assert.equal(result.status, 502);
  assert.ok((await result.json()).message);
});
