import test from "node:test";
import assert from "node:assert/strict";
import { workItems } from "../web/work-items.ts";

const today = "2026-12-05";
const list = (data, role) => workItems(data, { id: role, role }, false, today);
const ids = (items) => items.map((item) => item.entity).sort();

test("personal work uses the assigned owner and scheduled follow-up day and excludes closed tasks", () => {
  const data = {
    customers: [
      { id: "planned", owner: "sales", next: today },
      { id: "computed", owner: "sales", maintenanceDue: "2026-12-01" },
      {
        id: "rescheduled",
        owner: "sales",
        next: "2026-12-09",
        maintenanceDue: "2026-12-01",
      },
      { id: "team", owner: "other", next: today },
    ],
    tasks: ["open", "in_progress", "waiting", "completed", "cancelled"].map(
      (status) => ({ id: status, assignee: "sales", status }),
    ),
    inquiries: [
      { id: "request", customer: "planned", status: "new" },
      { id: "team-request", customer: "team", status: "new" },
      { id: "handled-request", customer: "planned", status: "quoted" },
    ],
  };
  assert.deepEqual(ids(list(data, "sales")), [
    "computed",
    "in_progress",
    "open",
    "planned",
    "request",
    "waiting",
  ]);
  assert.deepEqual(ids(list(data, "customer")), []);
});

test("quotations enter the assigned approval step, latest returned revision or pending publication exactly once", () => {
  const quote = (id, status, extra = {}) => ({
    id,
    status,
    createdBy: "sales",
    revision: 1,
    group: id,
    valid: "2026-12-31",
    ...extra,
  });
  const data = {
    quotes: [
      quote("approve", "pending", { approvers: ["owner", "manager"], step: 1 }),
      quote("self", "pending", {
        approvers: ["manager"],
        step: 0,
        submittedBy: "manager",
      }),
      quote("bad-node", "pending", {
        approvers: ["sales"],
        step: 0,
        createdBy: "other",
      }),
      quote("returned", "rejected"),
      quote("old", "rejected", { group: "g1" }),
      quote("revised", "draft", { group: "g1", revision: 2 }),
      quote("publish", "approved"),
      quote("sent", "approved", { published: true }),
      quote("expired", "approved", { valid: "2026-12-01" }),
      quote("sold", "accepted", { group: "g2" }),
      quote("older", "rejected", { group: "g2" }),
      quote("void", "void"),
    ],
  };
  assert.deepEqual(ids(list(data, "manager")), ["approve"]);
  assert.deepEqual(ids(list(data, "owner")), []);
  const sales = list(data, "sales");
  assert.deepEqual(ids(sales), ["expired", "publish", "returned", "revised"]);
  assert.equal(sales.find((i) => i.entity === "expired").title, "修订过期报价");
});

test("unverified money never releases an order and reconciled receipts leave the management queue", () => {
  const order = (id, paid, extra = {}) => ({
    id,
    total: 100.03,
    depositPct: 30,
    paid,
    status: "confirmed",
    balanceDue: today,
    ...extra,
  });
  const data = {
    orders: [
      order("short", 30),
      order("eligible", 30.01),
      order("settled", 100.03, { released: true }),
      order("cancelled", 1, { status: "cancelled" }),
      order("missing", 30, { depositPct: null }),
    ],
    receipts: [
      {
        id: "lead",
        status: "pending",
        amount: 500,
        allocations: [{ order: "short", amount: 500 }],
      },
      { id: "verified", status: "verified" },
      { id: "reversed", status: "reversed" },
    ],
    adjustments: [
      { id: "adjust", status: "pending" },
      { id: "approved", status: "approved" },
    ],
  };
  assert.deepEqual(ids(list(data, "manager")), ["eligible"]);
  assert.deepEqual(ids(list(data, "owner")), [
    "adjust",
    "eligible",
    "lead",
    "missing",
    "short",
  ]);
  assert.deepEqual(ids(list(data, "sales")), ["eligible", "missing", "short"]);
});
