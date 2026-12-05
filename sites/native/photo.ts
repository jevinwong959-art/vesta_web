import { env } from "cloudflare:workers";
import { BadRequestException } from "./errors.mjs";
import { uid } from "../../server/db";

// The browser decodes and resizes the original. Accept only a single WebP still image.
function webPDimensions(b: Buffer) {
  if (b.length < 25 || b.toString("ascii",0,4) !== "RIFF" ||
      b.readUInt32LE(4) + 8 !== b.length || b.toString("ascii",8,12) !== "WEBP") return;
  let dimensions;
  for (let offset=12; offset + 8 <= b.length;) {
    const tag = b.toString("ascii",offset,offset+4);
    const size = b.readUInt32LE(offset+4), pos = offset+8;
    if (pos+size > b.length || tag === "ANIM" || tag === "ANMF") return;
    if (tag === "VP8 " && size >= 10 && b.subarray(pos+3,pos+6).toString("hex") === "9d012a")
      dimensions = [b.readUInt16LE(pos+6) & 16383,b.readUInt16LE(pos+8) & 16383];
    if (tag === "VP8L" && size >= 5 && b[pos] === 47) {
      const d = b.readUInt32LE(pos+1);
      dimensions = [(d & 16383)+1, ((d >>> 14) & 16383)+1];
    }
    offset = pos+size+(size%2);
  }
  return dimensions;
}
export async function withProductPhoto(content: unknown, save: (key: string)=>Promise<unknown>) {
  if (typeof content !== "string" || content.length > 7*1024*1024)
    throw new BadRequestException("图片过大 / Image is too large");
  const bytes = Buffer.from(content,"base64"), dimensions = webPDimensions(bytes);
  if (bytes.length > 5*1024*1024 || !dimensions?.every(n=>n>0 && n<=1600))
    throw new BadRequestException("请重新选择图片 / Choose the photo again");
  const key = uid("IMG")+".webp";
  await env.BUCKET.put(key,bytes,{httpMetadata:{contentType:"image/webp"}});
  try { return await save(key); }
  catch (e) { await env.BUCKET.delete(key); throw e; }
}
