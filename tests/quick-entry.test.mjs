import test from "node:test";
import assert from "node:assert/strict";
import { parseQuickEntry } from "../dist/server/quick-entry-parser.js";

test("quick entry resolves one Beijing business date and leaves ambiguous dates for review", () => {
  const today = "2026-12-05";
  for (const [input, date] of [
    ["明天下午联系客户", "2026-12-06"],
    ["后天", "2026-12-07"],
    ["day after tomorrow", "2026-12-07"],
    ["本周五", "2026-12-04"],
    ["下星期一", "2026-12-07"],
    ["Thursday", "2026-12-10"],
    ["next Friday", "2026-12-11"],
    ["12天后", "2026-12-17"],
    ["二十三天后", "2026-12-28"],
    ["in 30 days", "2027-01-04"],
    ["3 days later", "2026-12-08"],
    ["明天或下周三", ""],
    ["2026-02-31", ""],
    ["两三天后", ""],
    ["月底", ""],
    ["2099-03-04", "2099-03-04"],
  ])
    assert.equal(parseQuickEntry(input, today).date, date, input);
});

test("quick entry preserves whole amounts and requires explicit currency when ambiguous", () => {
  for (const [input, amount, currency] of [
    ["收到 PI-680-02 定金 USD 1,200.00，流水号 DEMO680", "1200.00", "USD"],
    ["$1,200.00", "1200.00", ""],
    ["￥1,200", "1200", ""],
    ["人民币 120.50", "120.50", "CNY"],
    ["收到 1,200.00 USD", "1200.00", "USD"],
    ["USD 60 或 CNY 450", "", ""],
    ["USD 50 和 USD 30", "", "USD"],
    ["USD 12,00.00", "", "USD"],
    ["USD 1 200", "", "USD"],
    ["USD 1,2,00", "", "USD"],
    ["USD 1.234", "", "USD"],
    ["USD 1e4", "", "USD"],
    ["人民币2万", "", "CNY"],
  ]) {
    const parsed = parseQuickEntry(input, "2026-12-05");
    assert.equal(parsed.amount, amount, input);
    assert.equal(parsed.currency, currency, input);
  }
});
