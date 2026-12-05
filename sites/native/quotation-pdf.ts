import Decimal from "decimal.js";
import {
  PDFDocument, PDFHexString, PDFName, PDFString, StandardFonts,
  beginText, endText, rgb, setFillingRgbColor, setFontAndSize, setTextMatrix, showText,
} from "pdf-lib";
import { productCopy } from "../../server/product-copy";
import type { RecordData } from "../../server/db";

const margin = 40;
const paper: [number, number] = [595.28, 841.89];
const ink = rgb(0.1, 0.17, 0.22);
const line = rgb(0.78, 0.81, 0.82);
const isLatin = (c: string) => /^[ -~]$/.test(c);
const utf16 = (s: string) => s.split("").map(c => c.charCodeAt(0).toString(16).padStart(4, "0")).join("");

// Use Adobe's standard Simplified Chinese CID font and provide an explicit
// Unicode map for search, selection and extraction in PDF readers.
function registerChineseFont(doc: PDFDocument, characters: Set<string>) {
  const ctx = doc.context;
  const descriptor = ctx.register(ctx.obj({
    Type: "FontDescriptor", FontName: "STSong-Light", Flags: 6, FontBBox: [-25, -254, 1000, 880],
    ItalicAngle: 0, Ascent: 880, Descent: -120, CapHeight: 880, StemV: 80,
  }));
  const cid = ctx.register(ctx.obj({
    Type: "Font", Subtype: "CIDFontType0", BaseFont: "STSong-Light",
    CIDSystemInfo: { Registry: PDFString.of("Adobe"), Ordering: PDFString.of("GB1"), Supplement: 5 },
    DW: 1000, FontDescriptor: descriptor,
  }));
  const mappings = [...characters].map(c => "<" + utf16(c) + "> <" + utf16(c) + ">");
  const blocks: string[] = [];
  for (let i = 0; i < mappings.length; i += 100) {
    const entries = mappings.slice(i, i + 100);
    blocks.push(entries.length + " beginbfchar\n" + entries.join("\n") + "\nendbfchar");
  }
  const cmap = "/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n" +
    "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n" +
    "/CMapName /VestaUnicode def\n/CMapType 2 def\n3 begincodespacerange\n" +
    "<0000> <d7ff>\n<e000> <ffff>\n<d800dc00> <dbffdfff>\nendcodespacerange\n" +
    blocks.join("\n") + "\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend";
  return ctx.register(ctx.obj({
    Type: "Font", Subtype: "Type0", BaseFont: "STSong-Light", Encoding: "UniGB-UTF16-H",
    DescendantFonts: [cid], ToUnicode: ctx.register(ctx.flateStream(cmap)),
  }));
}

export async function quotationPdf(quote: RecordData, english: boolean) {
  const t = (zh: string, en: string) => english ? en : zh;
  const document = await PDFDocument.create();
  document.setTitle("VESTA · " + t("报价单", "Quotation") + " · " + quote.id);
  const latin = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const characters = new Set<string>();
  const fontKey = PDFName.of("VestaCJK");
  let page = document.addPage(paper);
  let y = paper[1] - margin;
  const charWidth = (c: string, size: number, heavy: boolean) =>
    isLatin(c) ? (heavy ? bold : latin).widthOfTextAtSize(c, size) : size;
  function draw(value: string, x: number, baseline: number, size: number, heavy = false) {
    const runs = value.match(/[ -~]+|[^ -~]+/gu) || [];
    for (const run of runs) {
      if (isLatin(run[0])) {
        const font = heavy ? bold : latin;
        page.drawText(run, { font, size, x, y: baseline, color: ink });
        x += font.widthOfTextAtSize(run, size);
      } else {
        for (const c of run) characters.add(c);
        page.pushOperators(beginText(), setFillingRgbColor(0.1, 0.17, 0.22), setFontAndSize(fontKey, size),
          setTextMatrix(1, 0, 0, 1, x, baseline), showText(PDFHexString.of(utf16(run))), endText());
        x += [...run].length * size;
      }
    }
  }
  function wrap(value: unknown, width: number, size: number, heavy = false) {
    const result: string[] = [];
    let text = "", used = 0;
    const clean = String(value ?? "").replace(/\r\n?/g, "\n").replace(/\t/g, "    ").replace(/[\x00-\x09\x0b-\x1f\x7f]/g, "");
    for (const token of clean.match(/[!-~]+| +|[^ -~]/gu) || []) {
      if (token === "\n") { result.push(text.trimEnd()); text = ""; used = 0; continue; }
      const tokenWidth = [...token].reduce((total, c) => total + charWidth(c, size, heavy), 0);
      if (text && tokenWidth <= width && used + tokenWidth > width) {
        result.push(text.trimEnd()); text = ""; used = 0;
      }
      if (!text && /^ +$/.test(token)) continue;
      for (const c of token) {
        const w = charWidth(c, size, heavy);
        if (text && used + w > width) { result.push(text); text = ""; used = 0; }
        text += c;
        used += w;
      }
    }
    result.push(text);
    return result;
  }
  const newPage = () => { page = document.addPage(paper); y = paper[1] - margin; };
  function paragraph(value: unknown, size = 10, heavy = false) {
    for (const text of wrap(value, paper[0] - margin * 2, size, heavy)) {
      if (y < 60) newPage();
      draw(text, margin, y, size, heavy);
      y -= size + 6;
    }
  }
  const tableWidths = [64, 96, 145, 47, 76, 86];
  const labels = ["SKU", t("产品", "Product"), t("规格", "Specification"), t("数量", "Qty."), t("单价", "Unit price"), t("金额", "Amount")];
  function header() {
    page.drawRectangle({ x: margin, y: y-6, width: 514, height: 20, color: rgb(0.9, 0.94, 0.94) });
    let x = margin + 4;
    labels.forEach((label, i) => { draw(label, x, y, 9, true); x += tableWidths[i]; });
    y -= 22;
  }
  function row(values: unknown[], widths: number[], repeatHeader = false) {
    const columns = values.map((value, i) => wrap(value, widths[i] - 8, 9));
    const lines = Math.max(...columns.map(column => column.length));
    const room = () => Math.max(0, Math.floor((y - 51) / 13) + 1);
    if (lines > room() && lines <= 53) { newPage(); if (repeatHeader) header(); }
    for (let index = 0; index < lines; index++) {
      if (room() === 0) { newPage(); if (repeatHeader) header(); }
      let x = margin + 4;
      columns.forEach((column, i) => {
        if (column[index]) draw(column[index], x, y, 9);
        x += widths[i];
      });
      y -= 13;
    }
    page.drawLine({ start: { x: margin, y: y + 7 }, end: { x: paper[0] - margin, y: y + 7 }, thickness: 0.45, color: line });
    y -= 7;
  }
  const number = new Intl.NumberFormat(english ? "en-US" : "zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const price = (value: unknown) => quote.currency + " " + number.format(Number(value ?? 0));
  paragraph("VESTA · " + t("报价单", "Quotation"), 22, true);
  paragraph(quote.id + " · V" + quote.revision);
  const customer = quote.customerSnapshot || {};
  for (const field of [english ? customer.en || customer.name : customer.name, customer.contact, customer.address]) {
    if (field) paragraph(field);
  }
  paragraph(t("币种", "Currency") + " · " + quote.currency);
  y -= 10;
  if (y < 95) newPage();
  header();
  for (const item of quote.items.map(productCopy)) {
    row([item.sku, english ? item.en || item.name : item.name, english ? item.specEn || item.spec : item.spec,
      item.qty, number.format(item.price), number.format(new Decimal(item.price).times(item.qty).toNumber())], tableWidths, true);
  }
  y -= 10;
  const terms = [
    [t("有效期", "Valid until"), quote.valid], [t("交期", "Delivery"), quote.eta],
    [t("运费", "Freight"), price(quote.freight)], [t("其他费用", "Other fees"), price(quote.fees)],
    [t("折扣", "Discount"), price(quote.discount)], [t("总额", "Total"), price(quote.total)],
    [t("预付款", "Deposit"), quote.depositPct == null ? "" : quote.depositPct + "%"],
    [t("尾款到期", "Balance due"), quote.balanceDue], [t("付款条款", "Payment terms"), quote.paymentTerms],
    [t("贸易条款", "Trade terms"), [quote.terms, quote.port, quote.destination].filter(Boolean).join(" · ")],
    [t("税费", "Taxes"), quote.taxNotes], [t("说明", "Notes"), quote.note],
  ];
  for (const fields of terms) row(fields, [110, 404]);
  const font = registerChineseFont(document, characters);
  const pages = document.getPages();
  pages.forEach((p, index) => {
    p.node.setFontDictionary(fontKey, font);
    const footer = "VESTA   " + (index + 1) + " / " + pages.length;
    p.drawText(footer, { font: latin, size: 8, x: paper[0] - margin - latin.widthOfTextAtSize(footer, 8), y: 26, color: ink });
  });
  return document.save();
}
