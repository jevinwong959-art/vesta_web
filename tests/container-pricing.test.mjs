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
