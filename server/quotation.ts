import { productCopy } from "./product-copy";
import { chromium } from "playwright-core";
import { RecordData } from "./db";
import Decimal from "decimal.js";

export async function quotationPdf(q: RecordData, en: boolean) {
  const browser = await chromium.launch({
    channel: process.env.CHROMIUM_PATH ? undefined : "msedge",
    executablePath: process.env.CHROMIUM_PATH,
    headless: true,
  });
  try {
    const page = await browser.newPage({ javaScriptEnabled: false });
    const escape = (value: unknown) =>
      String(value ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;");
    const fmt = (value: number) =>
      new Intl.NumberFormat(en ? "en-US" : "zh-CN", {
        style: "currency",
        currency: q.currency,
      }).format(value || 0);
    const t = (zh: string, eng: string) => (en ? eng : zh);
    const customer = q.customerSnapshot || {};
    const lineAmount = (value: number) =>
      new Intl.NumberFormat(en ? "en-US" : "zh-CN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(value);
    const row = (cells: unknown[]) =>
      "<tr>" +
      cells.map((c) => "<td>" + escape(c) + "</td>").join("") +
      "</tr>";
    const terms = [
      [t("有效期", "Valid until"), q.valid],
      [t("交期", "Delivery"), q.eta],
      [t("运费", "Freight"), fmt(q.freight)],
      [t("其他费用", "Other fees"), fmt(q.fees)],
      [t("折扣", "Discount"), fmt(q.discount)],
      [t("总额", "Total"), fmt(q.total)],
      [t("预付款", "Deposit"), q.depositPct + "%"],
      [t("尾款到期", "Balance due"), q.balanceDue],
      [t("付款条款", "Payment terms"), q.paymentTerms],
      [
        t("贸易条款", "Trade terms"),
        [q.terms, q.port, q.destination].filter(Boolean).join(" · "),
      ],
      [t("税费", "Taxes"), q.taxNotes],
      [t("说明", "Notes"), q.note],
    ];
    const lines = q.items
      .map(productCopy)
      .map((i: any) =>
        row([
          i.sku,
          en ? i.en : i.name,
          en ? i.specEn || i.spec : i.spec,
          i.qty,
          lineAmount(i.price),
          lineAmount(new Decimal(i.price).times(i.qty).toNumber()),
        ]),
      )
      .join("");
    await page.setContent(
      '<meta charset="utf-8"><style>@page{size:A4;margin:16mm}body{font:11pt Arial,Microsoft YaHei,sans-serif;color:#192331}p{overflow-wrap:anywhere}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{border-bottom:1px solid #ccd2da;text-align:left;vertical-align:top;padding:5px;overflow-wrap:anywhere;white-space:pre-wrap}tr{break-inside:avoid}h1{font-size:21pt}</style>' +
        "<h1>VESTA · " +
        t("报价单", "Quotation") +
        "</h1><p>" +
        escape(q.id) +
        " · V" +
        escape(q.revision) +
        "</p><p>" +
        [
          en ? customer.en || customer.name : customer.name,
          customer.contact,
          customer.address,
        ]
          .map(escape)
          .join("<br>") +
        "</p><p>" +
        t("币种", "Currency") +
        " · " +
        escape(q.currency) +
        "</p><table><colgroup><col style='width:13%'><col style='width:17%'><col style='width:29%'><col style='width:10%'><col style='width:14%'><col style='width:17%'></colgroup><thead><tr>" +
        [
          "SKU",
          t("产品", "Product"),
          t("规格", "Specification"),
          t("数量", "Qty."),
          t("单价", "Unit price"),
          t("金额", "Amount"),
        ]
          .map((h) => "<th>" + h + "</th>")
          .join("") +
        "</tr></thead><tbody>" +
        lines +
        "</tbody></table><br><table>" +
        terms.map(row).join("") +
        "</table>",
    );
    return await page.pdf({
      format: "A4",
      preferCSSPageSize: true,
      displayHeaderFooter: true,
      headerTemplate: "<span></span>",
      footerTemplate:
        '<div style="font:9px Arial;width:100%;text-align:right;padding:0 16mm;color:#46505d">VESTA · <span class="pageNumber"></span> / <span class="totalPages"></span></div>',
    });
  } finally {
    await browser.close();
  }
}
