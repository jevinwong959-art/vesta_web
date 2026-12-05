import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { z } from "zod";
import { allow, type User } from "../../server/auth";
import { read, transaction, type RecordData } from "../../server/db";
import { listData } from "../../server/domain";
import { templates, previewImport, commitImport } from "../../server/imports";
import { businessExport } from "../../server/views";
import { financialKinds, privateFile } from "../../server/trade-finance";
import { taskFile } from "../../server/tasks";
import { salesWorkbook } from "../../server/commissions";
import { quoteCostWorkbook, exportQuoteExcel } from "../../server/container-excel";
import { productCopy } from "../../server/product-copy";
import { quotationPdf } from "./quotation-pdf";

const csv = "text/csv; charset=utf-8";
const xlsx = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const staff = ["owner", "manager", "sales"];
function download(payload: string | Uint8Array, filename: string, type: string) {
  const clean = filename.replace(/[\x00-\x1f\x7f/\\]/g, "_");
  const fallback = clean.replace(/[^a-z\d._-]/gi, "_");
  const encoded = encodeURIComponent(clean).replace(/['()*]/g, c => "%" + c.charCodeAt(0).toString(16));
  return new Response(typeof payload === "string" ? payload : new Uint8Array(payload), { headers: {
    "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff",
    "content-disposition": 'attachment; filename="' + fallback + '"; filename*=UTF-8\'\'' + encoded,
  } });
}

function quoteItems(quote: RecordData, en: boolean) {
  const fields = en ? ["SKU", "Product", "Specifications", "Quantity", "Unit price", "Amount", "Currency"] :
    ["SKU", "商品", "规格", "数量", "单价", "金额", "币种"];
  const table = [fields, ...quote.items.map(productCopy).map((item: RecordData) => [
    item.sku, en ? item.en || item.name : item.name, en ? item.specEn || item.spec : item.spec,
    item.qty, item.price, Number((item.qty * item.price).toFixed(2)), quote.currency,
  ])];
  const cell = (value: unknown) =>
    '"' + String(value ?? "").replace(/^[\s]*[=+@-]/, m => "'" + m).replaceAll('"', '""') + '"';
  return "\uFEFF" + table.map(row => row.map(cell).join(",")).join("\r\n");
}

async function exportRows(user: User, kind: string, query: URLSearchParams) {
  allow(user, staff);
  if (!["customers", "products", "orders", "quotes", ...financialKinds].includes(kind)) throw new BadRequestException();
  let rows = await listData(user, kind);
  if (financialKinds.includes(kind)) {
    const q = (query.get("q") || "").toLowerCase();
    rows = rows.filter(r => {
      const state = r.paid === undefined ? "" : r.paid >= r.amount ? "已付" : r.paid ? "部分付款" : "未付";
      return (!query.get("company") || r.company === query.get("company")) &&
        (!query.get("currency") || r.currency === query.get("currency")) &&
        (!query.get("status") || state === query.get("status")) && JSON.stringify(r).toLowerCase().includes(q);
    });
  }
  const labels = new Map<string, string>();
  if (kind === "remittances" || kind === "freightPayments") {
    const linked = await listData(user, kind === "remittances" ? "bills" : "freights");
    for (const doc of linked) labels.set(doc.id, (kind === "remittances" ? doc.invoice : doc.workNo) || doc.id);
  }
  const content = businessExport(kind, rows, labels);
  await transaction(db => db.audit(user.id, "export", kind));
  return download(content, kind + ".csv", csv);
}

async function exportPricing(user: User, id: string, product: string) {
  allow(user, ["owner"]);
  const quote = (await listData(user, "quotes")).find(q => q.id === id);
  if (product === "workbook" && quote && Object.keys(quote.containerPricing || {}).length)
    return download(await quoteCostWorkbook(quote), "Internal-Quotation.xlsx", xlsx);
  const saved = quote?.containerPricing?.[product];
  if (!quote || !saved?.price) throw new BadRequestException("未保存此行核价");
  const bytes = await exportQuoteExcel({
    reference: quote.id, customer: quote.customerSnapshot.name, validThrough: quote.valid, terms: quote.terms,
  }, saved.settings, saved.margin, [saved]);
  return download(bytes, "Internal-Pricing.xlsx", xlsx);
}

export async function handleDocuments(request: Request, _env: unknown, user: User, url: URL): Promise<Response | null> {
  if (!url.pathname.startsWith("/api/v1/")) return null;
  const path = url.pathname.slice(8).split("/").map(decodeURIComponent);
  const [kind, id, operation, detail] = path;
  if (request.method === "GET") {
    if (kind === "quotes" && operation === "pricing" && path.length === 4) return exportPricing(user, id, detail);
    if (kind === "quotes" && path.length === 3 && ["items.csv", "document.pdf"].includes(operation)) {
      const quote = (await listData(user, "quotes")).find(q => q.id === id);
      if (!quote || !["approved", "accepted"].includes(quote.status)) throw new ForbiddenException();
      const en = url.searchParams.get("lang") === "en";
      if (operation === "items.csv") return download(quoteItems(quote, en), id + "-items.csv", csv);
      return download(await quotationPdf(quote, en), "quotation-" + id + ".pdf", "application/pdf");
    }
    if (kind === "sales-report.xlsx" && path.length === 1) {
      const sales = (url.searchParams.get("sales") || "").split(",").filter(Boolean);
      const bytes = await transaction(db => salesWorkbook(db, user, sales));
      return download(bytes, "Sales-Report.xlsx", xlsx);
    }
    if (kind === "export" && path.length === 2) return exportRows(user, id, url.searchParams);
    if (kind === "templates" && path.length === 2) {
      allow(user, staff);
      if (!Object.hasOwn(templates, id)) throw new BadRequestException("模板不存在");
      return download("\uFEFF" + templates[id], id + "-template.csv", csv);
    }
    if (kind === "trade" && path.length === 4 && detail === "file") {
      const fileId = url.searchParams.get("fileId") || undefined;
      if (id !== "tasks" && !financialKinds.includes(id)) throw new ForbiddenException();
      const file = await read(db => id === "tasks" ? taskFile(db, user, operation, fileId) :
        privateFile(db, user, id, operation, undefined, fileId));
      return download(Buffer.from(file.content, "base64"), file.name || "attachment.pdf", "application/pdf");
    }
  }
  if (request.method === "POST" && kind === "imports" && path.length === 3 && ["preview", "commit"].includes(operation)) {
    if (!user.csrf || request.headers.get("x-csrf-token") !== user.csrf) throw new ForbiddenException("CSRF token required");
    let result;
    if (operation === "preview") {
      let body;
      try { body = await request.json(); } catch { throw new BadRequestException("请求内容必须是 JSON / Invalid JSON"); }
      const { content } = z.object({ content: z.string().max(1024 * 1024) }).parse(body);
      result = await previewImport(user, id, content);
    } else result = await commitImport(user, id);
    return Response.json(result, { status: 201, headers: { "cache-control": "no-store" } });
  }
  return null;
}
