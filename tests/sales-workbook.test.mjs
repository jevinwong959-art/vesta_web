import { test } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { salesWorkbook } from "../dist/server/commissions.js";

test("sales workbook reconciles earlier receipts after reversal or full unallocation and reports each salesperson and currency", async () => {
  const staff = [
    { id: "s1", name: "虚构销售甲" },
    { id: "s2", name: "虚构销售乙" },
  ];
  const orders = [
    {
      id: "ORD-ONE",
      customer: "C1",
      currency: "USD",
      total: 1000,
      depositPct: 30,
    },
    {
      id: "ORD-TWO",
      customer: "C2",
      currency: "CNY",
      total: 200,
      depositPct: 30,
    },
  ];
  const receipts = [
    {
      id: "R1",
      status: "reversed",
      allocations: [{ order: "ORD-ONE", amount: 300 }],
      receivedAt: "2026-11-28",
    },
    { id: "R2", status: "verified", allocations: [], receivedAt: "2026-11-29" },
    {
      id: "R3",
      status: "verified",
      allocations: [{ order: "ORD-TWO", amount: 80 }],
    },
  ];
  const records = {
    orders,
    customers: [
      { id: "C1", name: "示例公司甲", owner: "s1" },
      { id: "C2", name: "示例公司乙", owner: "s2" },
    ],
    receipts,
    commissionPayouts: [],
    paymentEntries: [
      {
        order: "ORD-ONE",
        receipt: "R1",
        amount: -300,
        action: "receipt-reverse",
      },
      {
        order: "ORD-ONE",
        receipt: "R2",
        amount: -20,
        action: "receipt-unallocate",
      },
    ],
  };
  const db = {
    all: async (kind) => records[kind],
    client: { query: async () => ({ rows: staff }) },
  };
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(
    await salesWorkbook(db, { id: "owner", role: "owner" }, ["s1", "s2"]),
  );
  const values = (name) => book.getWorksheet(name).getSheetValues().slice(2);
  assert.deepEqual(
    values("USD 回款").map((r) => r[6]),
    [300, 20, -300, -20],
  );
  assert.deepEqual(
    values("销售汇总").map((r) => [r[1], r[2], r[5]]),
    [
      ["虚构销售乙", "CNY", 80],
      ["虚构销售甲", "USD", 0],
    ],
  );
  assert.equal(values("USD 订单")[0][8], "示例公司甲");
  assert.equal(values("CNY 回款")[0][6], 80);
});
