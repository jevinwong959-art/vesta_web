import { z } from "zod";
import { PDFDocument } from "pdf-lib";
import { read, transaction, uid } from "../../server/db";
import { allow } from "../../server/auth";
import { action, canCustomer, listedInCatalogue, signatureFields } from "../../server/domain";
import { notifyCompany } from "./mail";
import { BadRequestException, ForbiddenException, NotFoundException } from "./errors.mjs";

const contractInput = z.object({
  order:z.string(), contract:z.string().optional(), name:z.string().min(1).max(100),
  content:z.string().max(7*1024*1024), status:z.enum(["draft","signed"]).default("draft"),
  signedAt:z.string().optional(),
});
async function storedFile(bucket, key, mime, filename?) {
  const file = await bucket.get(key);
  if (!file) throw new NotFoundException();
  const headers = new Headers({"content-type":mime, "cache-control":"no-store","x-content-type-options":"nosniff"});
  if (filename) headers.set("content-disposition", 'attachment; filename="'+filename+'"');
  return new Response(file.body, {headers});
}
export async function handleFiles(request,env,user,url) {
  const parts=url.pathname.split("/").slice(3);
  const [kind,id,op]=parts;
  if (parts.length===3 && ["products","portal-catalogue"].includes(kind) && op==="photo") {
    if (kind==="products" && request.method==="POST") {
      const b=await request.json();
      const result=await action(user,"product-photo",{id,photoContent:b.content});
      return Response.json({id,photo:result.photo});
    }
    if (request.method!=="GET") return null;
    if (kind==="portal-catalogue") allow(user,["owner","manager","sales"]);
    const p=await read(db=>db.get("products",id));
    if (!p || !/^IMG-[a-z0-9-]+\.webp$/.test(p.photo) ||
      (kind==="portal-catalogue" && !listedInCatalogue(p)) ||
      (user.role==="customer" && !listedInCatalogue(p,user.customer))) throw new ForbiddenException();
    return storedFile(env.BUCKET,p.photo,"image/webp");
  }
  if (kind!=="contracts") return null;
  if (parts.length===3 && op==="download" && request.method==="GET") {
    const record=await read(async db=>{
      const c=await db.get("contracts",id);
      if (!c?.bytes || !/^CT-[a-z0-9-]+\.pdf$/.test(c.storageFile) ||
          !(await canCustomer(db,user,c.customer))) throw new ForbiddenException();
      return c;
    });
    return storedFile(env.BUCKET,record.storageFile,"application/pdf",record.storageFile);
  }
  if (parts.length!==1 || request.method!=="POST") return null;
  allow(user,["owner","manager","sales"]);
  const v=contractInput.parse(await request.json());
  const bytes=Buffer.from(v.content,"base64");
  if (bytes.length>5*1024*1024 || bytes.toString("ascii",0,5)!=="%PDF-") throw new BadRequestException("请上传 5 MB 以内的 PDF");
  let pages;
  try { pages=(await PDFDocument.load(bytes,{throwOnInvalidObject:true})).getPageCount(); if (!pages||pages>500) throw Error(); }
  catch { throw new BadRequestException("无效、加密或超过 500 页的 PDF"); }
  const signature=v.status==="signed"?signatureFields(v.signedAt,user):{status:"draft"};
  const key=uid("CT")+".pdf";
  await env.BUCKET.put(key,bytes,{httpMetadata:{contentType:"application/pdf"}});
  try {
    const result=await transaction(async db=>{
      const o=await db.get("orders",v.order);
      if (!o || !(await canCustomer(db,user,o.customer))) throw new ForbiddenException();
      const a=v.contract?await db.get("contracts",v.contract):undefined;
      if (v.contract && (!a || a.order!==o.id || a.status==="signed" || a.bytes))
        throw new BadRequestException("请为已上传或已签署合同创建新版本");
      const id=a?.id||uid("CT");
      const c=await db.put("contracts",{...a,id,group:a?.group||id,order:o.id,customer:o.customer,name:a?.name||v.name,
        fileName:v.name,storageFile:key,...signature,pages,bytes:bytes.length,version:a?.version||1,
        amount:a?.amount??o.total,currency:o.currency,at:new Date().toISOString()});
      await notifyCompany(db,o.customer,"contracts",id,"contract-upload","合同可下载 / Contract available");
      await db.audit(user.id,"contract-upload",id);
      return c;
    });
    return Response.json(result,{status:201});
  } catch(e) { await env.BUCKET.delete(key); throw e; }
}
