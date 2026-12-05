import Decimal from "decimal.js";
type Row = { id: string; [key: string]: any };
export function workItems(
  data: Record<string, Row[]>,
  user: { id: string; role: string },
  en: boolean,
  today: string,
) {
  const T = (zh: string, english: string) => (en ? english : zh);
  const items: Row[] = [];
  if (!["owner", "manager", "sales"].includes(user.role)) return items;
  function add(kind: string, row: Row, title: string, due?: string) {
    items.push({
      id: kind + "-" + row.id,
      kind,
      entity: row.id,
      customer: row.customer,
      title,
      due,
      product: row.product,
    });
  }
  if (user.role === "owner") {
    for (const r of data.receipts || [])
      if (r.status === "pending")
        add("receipts", r, T("核实回款线索", "Verify payment lead"));
    for (const r of data.adjustments || [])
      if (r.status === "pending")
        add("adjustments", r, T("审批库存调整", "Review stock adjustment"));
  }
  const quotes = data.quotes || [];
  const latest = new Map<string, number>();
  const accepted = new Set<string>();
  for (const q of quotes) {
    const group = q.group || q.id;
    if (q.status === "accepted") accepted.add(group);
    if (q.status !== "void")
      latest.set(group, Math.max(latest.get(group) || 0, q.revision || 1));
  }
  for (const q of quotes) {
    const group = q.group || q.id;
    if (accepted.has(group)) continue;
    if (
      ["owner", "manager"].includes(user.role) &&
      q.status === "pending" &&
      q.approvers?.[q.step] === user.id &&
      q.createdBy !== user.id &&
      q.submittedBy !== user.id
    ) {
      const hours = data.settings?.find((r) => r.id === "rules")?.approvalHours;
      const start = Date.parse(q.stepStartedAt || q.submittedAt);
      const due =
        hours && Number.isFinite(start)
          ? new Date(start + hours * 3600000).toLocaleDateString("en-CA", {
              timeZone: "Asia/Shanghai",
            })
          : undefined;
      add("quotes", q, T("审批报价", "Review quotation"), due);
    }
    if (q.createdBy !== user.id || latest.get(group) !== (q.revision || 1))
      continue;
    if (q.status === "draft")
      add(
        "quotes",
        q,
        T("完善并提交报价", "Review and submit quotation"),
        q.valid,
      );
    else if (q.status === "rejected")
      add(
        "quotes",
        q,
        T("按退回意见修订报价", "Revise returned quotation"),
        q.valid,
      );
    else if (q.status === "approved" && !q.published)
      add(
        "quotes",
        q,
        q.valid < today
          ? T("修订过期报价", "Revise expired quotation")
          : T("发布已批准报价", "Publish approved quotation"),
        q.valid,
      );
  }
  for (const r of data.tasks || [])
    if (
      r.assignee === user.id &&
      ["open", "in_progress", "waiting"].includes(r.status)
    )
      add("tasks", r, r.title, r.due);
  for (const c of data.customers || []) {
    const due = c.next || c.maintenanceDue;
    if (c.owner === user.id && due && due <= today)
      add("customers", c, T("记录客户跟进", "Follow up with customer"), due);
  }
  if (user.role === "manager")
    for (const o of data.orders || []) {
      if (
        o.status === "confirmed" &&
        !o.released &&
        o.depositPct != null &&
        o.paid != null &&
        o.total != null &&
        new Decimal(o.paid).gte(
          new Decimal(o.total).times(o.depositPct).div(100).toDecimalPlaces(2),
        )
      )
        add("orders", o, T("释放生产", "Release production"), o.eta);
    }
  if (user.role === "sales" || user.role === "owner")
    for (const o of data.orders || []) {
      if (
        o.status === "confirmed" &&
        o.paid < o.total &&
        o.balanceDue &&
        o.balanceDue <= today
      )
        add(
          "orders",
          o,
          T("跟进到期应收", "Follow up on outstanding payment"),
          o.balanceDue,
        );
    }
  for (const r of data.inquiries || [])
    if (
      r.status === "new" &&
      data.customers?.some((c) => c.id === r.customer && c.owner === user.id)
    )
      add("inquiries", r, T("受理采购需求", "Review purchase request"), r.eta);
  return items;
}
