import { ForbiddenException } from "@nestjs/common";
import { z } from "zod";
import { User, allow } from "./auth";
import { Store, uid, type RecordData } from "./db";
import { canCustomer } from "./domain";
import { businessDay, businessNow } from "./clock";
import { attachedFile, label, date, memo, must, reject } from "./trade-finance";
const statuses = z.enum(["open", "in_progress", "waiting", "completed"]);
export async function visibleTask(db: Store, u: User, t: RecordData) {
  allow(u, ["owner", "manager", "sales"]);
  if (t.customer && !(await canCustomer(db, u, t.customer))) return false;
  return (
    t.creator === u.id ||
    t.assignee === u.id ||
    (t.visibility === "team" && (u.role === "owner" || t.team === u.team))
  );
}
export async function tasks(db: Store, u: User) {
  allow(u, ["owner", "manager", "sales"]);
  const rows = [];
  for (const t of await db.all("tasks"))
    if (await visibleTask(db, u, t))
      rows.push({
        ...t,
        overdue: t.status !== "completed" && t.due < businessDay(),
      });
  return rows;
}
export async function taskFile(
  db: Store,
  u: User,
  id: string,
  fileId?: string,
) {
  const t = await must(db, "tasks", id);
  if (!(await visibleTask(db, u, t))) throw new ForbiddenException();
  return attachedFile(db, "tasks", t, undefined, fileId);
}
export async function taskAction(db: Store, u: User, action: string, b: any) {
  allow(u, ["owner", "manager", "sales"]);
  const old = b.id ? await must(db, "tasks", b.id) : undefined;
  if (
    old &&
    (!(await visibleTask(db, u, old)) ||
      (![old.creator, old.assignee].includes(u.id) &&
        !["manager", "owner"].includes(u.role)))
  )
    throw new ForbiddenException();
  if (action === "task-file" || action === "task-status") {
    if (!old) reject("请选择任务");
    if (action === "task-file") return attachedFile(db, "tasks", old, b);
    return db.put("tasks", {
      ...old,
      status: statuses.parse(b.status),
      updatedBy: u.id,
      at: businessNow().toISOString(),
    });
  }
  const v = z
    .object({
      title: label,
      status: statuses.optional(),
      assignee: label,
      due: date,
      notes: memo,
      customer: z.string().max(100).default(""),
      visibility: z.enum(["private", "team"]),
    })
    .parse(b);
  const member = (
    await db.client.query(
      "SELECT id,role,team FROM users WHERE id=$1 AND active AND role<>'customer'",
      [v.assignee],
    )
  ).rows[0];
  if (!member || (u.role !== "owner" && member.team !== u.team))
    reject("请选择团队内负责人");
  if (
    v.customer &&
    (!(await canCustomer(db, u, v.customer)) ||
      !(await canCustomer(db, member, v.customer)))
  )
    throw new ForbiddenException("负责人没有该客户权限");
  return db.put("tasks", {
    ...old,
    ...v,
    id: old?.id || uid("TASK"),
    creator: old?.creator || u.id,
    team: member.team,
    status: old ? (v.status ?? old.status) : "open",
    at: businessNow().toISOString(),
  });
}
