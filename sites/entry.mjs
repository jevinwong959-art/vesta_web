import { withDatabase } from "./native/store.mjs";
import { handleAccount, requireSession } from "./native/account.mjs";
import { handleBusiness, runBusinessMaintenance } from "./native/business.ts";
import { handleDocuments } from "./native/documents.ts";
import { handleFiles } from "./native/files.ts";
import { runNativeBackup } from "./native/backup.mjs";
import { deliverNativeMail } from "./native/mail.ts";
import { ZodError } from "zod";
import { tradeErrorDetails } from "../server/trade-errors";
import assets from "virtual:vesta-assets";

const mime = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  svg: "image/svg+xml",
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const { pathname } = url;
    if (pathname.startsWith("/api/v1/")) {
      try {
        return await withDatabase(env.DB, async () => {
          if (pathname === "/api/v1/health" && request.method === "GET") {
            await env.DB.prepare("SELECT 1 FROM users LIMIT 1").all();
            return json({ok:true, mode:"operations", database:"D1", files:"R2",referenceDate:null});
          }
          if (request.method === "POST") {
            if (request.headers.get("origin") !== url.origin) return json({message:"Origin rejected"},403);
            if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))
              return json({message:"Content-Type must be application/json"},415);
            const maxBytes = 8*1024*1024;
            if (Number(request.headers.get("content-length")) > maxBytes)
              return json({message:"请求过大 / Request too large"},413);
            const reader=request.body?.getReader(), chunks=[];
            let total=0;
            if (reader) {
              while (true) {
                const {value,done}=await reader.read();
                if(done) break;
                total+=value.byteLength;
                if(total>maxBytes) { await reader.cancel(); return json({message:"请求过大 / Request too large"},413); }
                chunks.push(value);
              }
            }
            request=new Request(request.url,{method:"POST",headers:request.headers,body:new Blob(chunks)});
          } else if(request.method!=="GET") return json({message:"Method not allowed"},405);
          let response=await handleAccount(request,env,url);
          if (!response) {
            const user=await requireSession(request,env);
            if (pathname==="/api/v1/reference-rate") ctx.waitUntil(maintenance(env));
            response=await handleBusiness(request,env,user,url)
              ?? await handleDocuments(request,env,user,url)
              ?? await handleFiles(request,env,user,url);
          }
          if (!response) return json({message:"接口不存在 / Not found"},404);
          response.headers.set("cache-control","no-store");
          response.headers.set("x-content-type-options","nosniff");
          return response;
        });
      } catch(e) {
        if(e instanceof ZodError) return json({message:e.issues.map(i=>i.path.join(".")+" "+i.message).join(", "),code:"invalid_field",field:e.issues[0]?.path[0]},400);
        if(e instanceof SyntaxError) return json({message:"无效 JSON / Invalid JSON"},400);
        const status=e.getStatus?.() || e.status || e.statusCode || 500;
        if (status>=500 && status!==503) console.error("Vesta API error",pathname.split("/").slice(0,4).join("/"),e.name);
        const message=status>=500 && status!==503 ? "服务异常 / Service error" : e.message;
        return json({message,...tradeErrorDetails(message),...(e.field?{field:e.field}:{})},status);
      }
    }
    const path = pathname === "/" ? "/index.html" : pathname;
    if (path === "/favicon.ico") return new Response(null,{status:204});
    if (!Object.hasOwn(assets, path)) return new Response("Not found", { status: 404 });
    if (!["HEAD", "GET"].includes(request.method))
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    return new Response(request.method === "HEAD" ? null : assets[path], {
      headers: {
        "Content-Type": mime[path.split(".").pop()],
        "Cache-Control": path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
        "Content-Security-Policy": "default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
      },
    });
  },
  async scheduled(_event,env,ctx) {
    ctx.waitUntil(withDatabase(env.DB,()=>maintenance(env)));
  },
};
async function maintenance(env) {
  // Run sequentially to keep the operational jobs from competing for the same D1 revision.
  for (const job of [runBusinessMaintenance, deliverNativeMail, runNativeBackup]) {
    try { await job(env); }
    catch { console.error("Vesta maintenance failed", job.name); }
  }
}
function json(body,status=200) {
  return Response.json(body,{status,headers:{"cache-control":"no-store","x-content-type-options":"nosniff"}});
}
