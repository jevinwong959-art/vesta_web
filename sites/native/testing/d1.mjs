import { createRequire } from "node:module";
import { resolve } from "node:path";
import { readFile, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";

const require = createRequire(import.meta.url);

// Keep the real workerd D1 binding in its Worker. The Windows Miniflare
// synchronous Node-binding proxy can deadlock. This fixture is loopback-only
// and accepts requests solely from the test which owns its temporary database.
const fixture = `
export default { async fetch(request, env) {
  if (request.method!=="POST" || request.headers.get("authorization")!==env.TEST_ID)
    return new Response(null,{status:404});
  try {
    const url=new URL(request.url);
    if (url.pathname==="/r2") {
      const op=url.searchParams.get("op"), key=url.searchParams.get("key");
      if (op==="put") { await env.BUCKET.put(key,request.body,{httpMetadata:{contentType:request.headers.get("content-type")}}); return Response.json(true); }
      if (op==="get") { const data=await env.BUCKET.get(key); return data ? new Response(data.body) : new Response(null,{status:404}); }
      if (op==="list") return Response.json(await env.BUCKET.list({prefix:key || "",cursor:url.searchParams.get("cursor") || undefined}));
      if (op==="delete") { await env.BUCKET.delete(await request.json()); return Response.json(true); }
    }
    const {op, statements} = await request.json();
    const queries = statements.map(({sql,args})=>args.length ? env.DB.prepare(sql).bind(...args) : env.DB.prepare(sql));
    let result;
    if (op==="batch") result=await env.DB.batch(queries);
    else if (op==="first") result=await queries[0].first();
    else if (op==="all") result=await queries[0].all();
    else if (op==="run") result=await queries[0].run();
    else throw Error("Unknown test operation");
    return Response.json(result);
  } catch(error) { return new Response(String(error.message)+" "+String(error.cause?.message??""),{status:400}); }
} };`;
export async function createTestDb() {
  const roots = process.env.D1_TEST_MODULES
    ? [resolve(process.env.D1_TEST_MODULES, "..")]
    : undefined;
  const { Miniflare } = require(require.resolve("miniflare", { paths: roots }));
  const id = randomUUID();
  const runtime = new Miniflare({
    modules: true,
    script: fixture,
    cf: false,
    host: "127.0.0.1",
    bindings: { TEST_ID: id },
    compatibilityDate: "2026-05-01",
    d1Databases: ["DB"],
    r2Buckets: ["BUCKET"],
  });
  try {
    const url = await runtime.ready;
    async function rpc(op, statements) {
      const response = await fetch(url, {
        method: "POST",
        headers: { authorization: id },
        body: JSON.stringify({ op, statements }),
      });
      if (!response.ok) throw Error(await response.text());
      return response.json();
    }
    const statement = (sql, args = []) => ({
      sql,
      args,
      bind: (...values) => statement(sql, values),
      all: () => rpc("all", [{ sql, args }]),
      run: () => rpc("run", [{ sql, args }]),
      first: () => rpc("first", [{ sql, args }]),
    });
    const db = {
      prepare: statement,
      batch: (queries) => rpc("batch", queries),
    };
    const dir = new URL("../drizzle/", import.meta.url);
    for (const name of (await readdir(dir))
      .filter((x) => x.endsWith(".sql"))
      .sort()) {
      const sql = await readFile(new URL(name, dir), "utf8");
      for (const item of sql
        .split("--> statement-breakpoint")
        .map((x) => x.trim())
        .filter(Boolean))
        await db.prepare(item).run();
    }
    const storage = async (op, key = "", body, contentType, cursor) => {
      const target = new URL("/r2", url);
      target.searchParams.set("op", op);
      target.searchParams.set("key", key);
      if (cursor) target.searchParams.set("cursor", cursor);
      const headers = { authorization: id };
      if (contentType) headers["content-type"] = contentType;
      const response = await fetch(target, {
        method: "POST",
        headers,
        body,
        duplex: "half",
      });
      if (op === "get" && response.status === 404) return null;
      if (!response.ok) throw Error(await response.text());
      return response;
    };
    const bucket = {
      put: (k, b, o = {}) => storage("put", k, b, o.httpMetadata?.contentType),
      get: (k) => storage("get", k),
      list: async (o = {}) =>
        (await storage("list", o.prefix, "", null, o.cursor)).json(),
      delete: (keys) =>
        storage("delete", "", JSON.stringify(keys), "application/json"),
    };
    return { db, bucket, close: () => runtime.dispose() };
  } catch (error) {
    await runtime.dispose();
    throw error;
  }
}
