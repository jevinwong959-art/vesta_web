import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { quotationPdf } from "../dist/server/quotation.js";

// No database writes or mail delivery. Safe to run before initialization.
await import("../scripts/database.mjs");
const photo = await sharp({
  create: { width: 20, height: 20, channels: 3, background: "white" },
})
  .webp()
  .toBuffer();
assert.equal((await sharp(photo).metadata()).format, "webp");
const quote = {
  id: "DEPLOYMENT-CHECK",
  revision: 1,
  currency: "CNY",
  total: 20,
  customerSnapshot: { name: "虚构验证客户", en: "Fictional test customer" },
  items: [
    {
      sku: "TEST",
      name: "中文样品",
      en: "Test sample",
      spec: "仅验证文件生成",
      qty: 2,
      price: 10,
    },
  ],
};
for (const en of [false, true]) {
  const pdf = await PDFDocument.load(await quotationPdf(quote, en));
  assert.ok(pdf.getPageCount() > 0);
  console.log(
    `${en ? "English" : "Chinese"} quotation PDF: ${pdf.getPageCount()} page(s)`,
  );
}
console.log(
  "Runtime dependencies, image processing and quotation generation passed.",
);
