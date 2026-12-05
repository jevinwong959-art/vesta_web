import ExcelJS from "exceljs";
import {
  calculateQuoteLine,
  type QuoteLine,
  type QuoteSettings,
} from "./container-pricing";

export type QuoteDetails = {
  reference: string;
  customer: string;
  validThrough: string;
  terms: string;
};
export type PricedLine = {
  line: QuoteLine;
  price: NonNullable<ReturnType<typeof calculateQuoteLine>>;
};

export async function exportQuoteExcel(
  details: QuoteDetails,
  settings: QuoteSettings,
  margin: string,
  lines: PricedLine[],
) {
  const workbook = new ExcelJS.Workbook();
  appendPricing(workbook, details, settings, margin, lines, "");
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
function appendPricing(
  workbook: ExcelJS.Workbook,
  details: QuoteDetails,
  settings: QuoteSettings,
  margin: string,
  lines: PricedLine[],
  suffix: string,
) {
  const inputs = workbook.addWorksheet("Inputs" + suffix);
  inputs.addRows([
    ["Vesta quotation · internal pricing"],
    ["Customer", details.customer],
    ["Quote reference", details.reference],
    ["Valid through", details.validThrough],
    ["Customer terms", details.terms],
    [],
    ["Container capacity (m³)", +settings.capacity],
    ["Port charges (USD/container)", +settings.port],
    ["Consolidation (USD/container)", +settings.consolidation],
    ["Ocean freight (USD/container)", +settings.freight],
    ["Dutiable share (%)", +settings.dutyBasis],
    ["Duty rate (%)", +settings.dutyRate],
    ["Target profit (USD/container)", +settings.profitPerContainer],
    ["Target gross margin (%)", margin === "" ? undefined : +margin],
  ]);
  inputs.getColumn(1).width = 34;
  inputs.getColumn(2).width = 45;

  const headers = [
    "Product",
    "Code",
    "Specifications",
    "Length (cm)",
    "Width (cm)",
    "Height (cm)",
    "Units/carton",
    "Order cartons",
    "Supplier price/carton",
    "Currency",
    "CNY per USD",
    "Included tax (%)",
    "Duty override (%)",
    "Consolidation override/carton",
    "Profit override/carton",
    "Cartons/container",
    "Order CBM",
    "FOB (USD/carton)",
    "Port/carton",
    "Consolidation/carton",
    "Freight/carton",
    "Duty/carton",
    "Landed cost/carton",
    "Profit/carton",
    "Order profit",
    "Container profit",
    "Calculated price/carton",
    "Calculated amount",
    "Customer price/carton",
    "Customer amount",
  ];
  const sheet = workbook.addWorksheet("Pricing" + suffix);
  sheet.addRow(headers);
  const optionalNumber = (value: string) => (value === "" ? undefined : +value);
  const formula = (address: string, f: string, v: number, z = "0.00") => {
    sheet.getCell(address).value = {
      formula: f.replaceAll("Inputs!", inputs.name + "!"),
      result: v,
    };
    sheet.getCell(address).numFmt = z;
  };
  for (const [index, { line, price }] of lines.entries()) {
    const r = index + 2;
    sheet.addRow([
      line.product,
      line.code,
      line.specs,
      +line.length,
      +line.width,
      +line.height,
      optionalNumber(line.packing),
      +line.quantity,
      +line.supplierPrice,
      line.currency,
      +line.exchange,
      +line.tax,
      optionalNumber(line.dutyRate),
      optionalNumber(line.consolidation),
      optionalNumber(line.profit),
    ]);
    formula(`P${r}`, `Inputs!$B$7*1000000/(D${r}*E${r}*F${r})`, price.cartons);
    formula(`Q${r}`, `Inputs!$B$7/P${r}*H${r}`, price.cbm);
    formula(
      `R${r}`,
      `IF(J${r}="CNY",I${r}/K${r}/(1+L${r}/100),I${r})`,
      price.fob,
    );
    formula(`S${r}`, `Inputs!$B$8/P${r}`, price.port);
    formula(
      `T${r}`,
      `IF(ISNUMBER(N${r}),N${r},Inputs!$B$9/P${r})`,
      price.consolidation,
    );
    formula(`U${r}`, `Inputs!$B$10/P${r}`, price.freight);
    formula(
      `V${r}`,
      `R${r}*Inputs!$B$11/100*IF(ISNUMBER(M${r}),M${r},Inputs!$B$12)/100`,
      price.duty,
    );
    formula(`W${r}`, `SUM(R${r}:V${r})`, price.landed);
    formula(
      `X${r}`,
      `IF(ISNUMBER(O${r}),O${r},IF(ISNUMBER(Inputs!$B$14),W${r}/(1-Inputs!$B$14/100)-W${r},Inputs!$B$13/P${r}))`,
      price.profit,
    );
    formula(`Y${r}`, `X${r}*H${r}`, price.profitTotal);
    formula(`Z${r}`, `X${r}*P${r}`, price.profitContainer);
    formula(`AA${r}`, `W${r}+X${r}`, price.unitPrice, "0.000000");
    formula(`AB${r}`, `AA${r}*H${r}`, price.rawTotal);
    const current = calculateQuoteLine(line, settings, margin);
    if (current && current.customerUnit !== price.customerUnit) {
      // Historical quotes keep their issued box price when Excel recalculates.
      const cell = sheet.getCell("AC" + r);
      cell.value = price.customerUnit;
      cell.numFmt = "0.00";
      cell.note =
        "历史版本已采用的箱价 / Box price applied in this historical version";
    } else {
      formula("AC" + r, "ROUND(AA" + r + ",2)", price.customerUnit);
    }
    formula(`AD${r}`, `AC${r}*H${r}`, price.customerTotal);
  }
  const last = lines.length + 1;
  const total = last + 1;
  sheet.addRow(["Total"]);
  formula(
    `Y${total}`,
    `SUM(Y2:Y${last})`,
    lines.reduce((sum, row) => sum + row.price.profitTotal, 0),
  );
  formula(
    `AB${total}`,
    `SUM(AB2:AB${last})`,
    lines.reduce((sum, row) => sum + row.price.rawTotal, 0),
  );
  formula(
    `AD${total}`,
    `SUM(AD2:AD${last})`,
    lines.reduce((sum, row) => sum + row.price.totalCents, 0) / 100,
  );
  headers.forEach(
    (label, i) =>
      (sheet.getColumn(i + 1).width = Math.max(15, label.length + 2)),
  );
}
export async function quoteCostWorkbook(q: Record<string, any>) {
  const workbook = new ExcelJS.Workbook(),
    summary = workbook.addWorksheet("报价汇总");
  summary.addRow([
    "SKU",
    "商品",
    "报价数量",
    "计价单位",
    "报价币种",
    "报价币／USD",
    "计价单位／箱",
    "报价单价",
    "行金额",
  ]);
  const details = {
    reference: q.id,
    customer: q.customerSnapshot.name,
    validThrough: q.valid,
    terms: q.terms,
  };
  const head = q.containerPricingHead;
  let pricingRow = 1;
  if (head) {
    const lines = q.items
      .map((item: Record<string, any>) => q.containerPricing?.[item.product])
      .filter(Boolean);
    if (lines.length)
      appendPricing(workbook, details, head.settings, head.margin, lines, "");
  }
  for (const [index, item] of q.items.entries()) {
    const saved = q.containerPricing?.[item.product],
      n = index + 2;
    const divisor = saved ? item.qty / Number(saved.line.quantity) : null;
    const row = summary.addRow([
      item.sku,
      item.name,
      item.qty,
      item.unit,
      q.currency,
      saved?.usdRate,
      divisor,
      item.price,
    ]);
    if (saved) {
      if (!head)
        appendPricing(
          workbook,
          details,
          saved.settings,
          saved.margin,
          [saved],
          String(n),
        );
      pricingRow++;
      const boxPriceCell = head
        ? "Pricing!AC" + pricingRow
        : "Pricing" + n + "!AC2";
      row.getCell(8).value = {
        formula: "ROUND(" + boxPriceCell + "*F" + n + "/G" + n + ",2)",
        result: item.price,
      };
    }
    row.getCell(9).value = {
      formula: "ROUND(C" + n + "*H" + n + ",2)",
      result: Number((item.price * item.qty).toFixed(2)),
    };
  }
  for (const [title, value] of [
    ["运费", q.freight || 0],
    ["其他费用", q.fees || 0],
    ["折扣", -(q.discount || 0)],
  ])
    summary.addRow([title, null, null, null, null, null, null, null, value]);
  const last = summary.rowCount;
  summary.addRow([
    "合计",
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    { formula: "SUM(I2:I" + last + ")", result: q.total },
  ]);
  summary.columns.forEach((c) => (c.width = 20));
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
