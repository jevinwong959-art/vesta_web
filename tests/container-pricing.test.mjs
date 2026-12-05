import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import {
  calculateQuoteLine,
  quoteDefaults,
  blankQuoteLine,
} from "../dist/server/container-pricing.js";
import { exportQuoteExcel } from "../dist/server/container-excel.js";
test("container pricing matches v41 USD/CNY cases and Excel formulas", async () => {
  const settings = Object.fromEntries(
    Object.entries({
      ...quoteDefaults,
      capacity: 1,
      port: 1,
      consolidation: 2,
      freight: 3,
      dutyRate: 10,
      dutyBasis: 100,
      profitPerContainer: 4,
    }).map(([k, v]) => [k, String(v)]),
  );
  for (const currency of ["USD", "CNY"]) {
    const line = {
      ...blankQuoteLine,
      product: "Demo",
      length: "100",
      width: "100",
      height: "100",
      quantity: "3",
      packing: "10",
      currency,
      exchange: "7",
      tax: "0",
      supplierPrice: currency === "USD" ? "10" : "70",
    };
    const price = calculateQuoteLine(line, settings, "");
    assert.equal(price.cartons, 1);
    assert.equal(price.customerTotal, 63);
    assert.equal(
      calculateQuoteLine({ ...line, length: "0" }, settings, ""),
      null,
    );
    const buffer = await exportQuoteExcel(
      { customer: "Demo", reference: "TEST" },
      settings,
      "",
      [{ line, price }],
    );
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(buffer);
    assert.deepEqual(book.getWorksheet("Pricing").getCell("AD2").value, {
      formula: "AC2*H2",
      result: 63,
    });
  }
});
test("half-cent box price and shared workbook agree while a legacy applied price stays frozen", async () => {
  const { quoteCostWorkbook } =
    await import("../dist/server/container-excel.js");
  const settings = Object.fromEntries(
    Object.keys(quoteDefaults).map((k) => [k, "0"]),
  );
  Object.assign(settings, { capacity: "60", freight: "60" });
  const line = {
    ...blankQuoteLine,
    product: "Example",
    length: "50",
    width: "50",
    height: "30",
    quantity: "1000",
    packing: "1",
    supplierPrice: "10",
  };
  const price = calculateQuoteLine(line, settings, "");
  assert.equal(price.customerUnit, 10.08);
  assert.equal(price.customerTotal, 10080);
  const snap = { line, price, settings, margin: "", usdRate: 1 };
  const q = {
    id: "EX",
    currency: "USD",
    customerSnapshot: { name: "Example" },
    items: ["a", "b"].map((product) => ({
      product,
      qty: 1000,
      price: 10.08,
      unit: "box",
    })),
    containerPricing: { a: snap, b: snap },
    containerPricingHead: snap,
    total: 20160,
  };
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await quoteCostWorkbook(q));
  assert.deepEqual(
    book.worksheets.map((s) => s.name),
    ["报价汇总", "Inputs", "Pricing"],
  );
  assert.equal(book.getWorksheet("Pricing").getCell("AC2").value.result, 10.08);
  assert.equal(
    book.getWorksheet("报价汇总").getCell("H3").value.formula,
    "ROUND(Pricing!AC3*F3/G3,2)",
  );
  delete q.containerPricingHead;
  q.containerPricing.a = {
    ...snap,
    price: {
      ...price,
      customerUnit: 10.07,
      customerTotal: 10070,
      totalCents: 1007000,
    },
  };
  q.items[0].price = 10.07;
  q.total = 20150;
  await book.xlsx.load(await quoteCostWorkbook(q));
  assert.equal(book.getWorksheet("Pricing2").getCell("AC2").value, 10.07);
  assert.equal(book.getWorksheet("报价汇总").getCell("I7").value.result, 20150);
});
