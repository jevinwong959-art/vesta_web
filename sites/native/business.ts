import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { allow, type User } from "../../server/auth";
import { read, transaction } from "../../server/db";
import { action, customerCatalogue, listData, scanReminders } from "../../server/domain";
import { detailView, searchView } from "../../server/views";
import { financeRows, rights } from "../../server/trade-finance";
import { tasks } from "../../server/tasks";
import { commissionPeople, commissionRates, commissionRows } from "../../server/commissions";
import { referenceRate, scheduledFx } from "../../server/fx";
import { retryNativeMail, type MailEnvironment } from "./mail";

const staff = ["owner", "manager", "sales"];
const sections = ["settings", "customers", "tasks", "task-entry", "finance", "commissions"];

async function tradeWorkspace(user: User, section: string | null) {
  allow(user, staff);
  if (section && !sections.includes(section)) throw new BadRequestException("Unknown workspace section");
  return read(async (db) => {
    const access = await rights(db, user);
    const includes = (name: string) => !section || section === name;
    const data: Record<string, unknown[]> = { tradeAccess: [access] };
    if (section !== "settings" && section !== "commissions") {
      const allStaff = user.role === "owner" ||
        (access.finance && !["tasks", "task-entry", "customers"].includes(section || ""));
      const members = await db.client.query(
        "SELECT id,name FROM users WHERE active AND role<>'customer' AND ($1 OR team=$2 OR id=$3) ORDER BY name",
        [allStaff, user.team ?? null, user.id],
      );
      data.tradeStaff = members.rows;
    }
    if (includes("customers") || section === "tasks") data.tasks = await tasks(db, user);
    if (includes("commissions")) {
      const rows = await commissionRows(db, user);
      const people = await commissionPeople(db, user, rows);
      data.commissionSummary = rows;
      data.commissionPeople = people;
      data.commissionRates = [await commissionRates(db)];
      if (section === "commissions") data.tradeStaff = people.map(({ id, name }) => ({ id, name }));
    }
    if (includes("settings") && user.role === "owner") data.tradeGrants = await db.all("tradeGrants");
    if (includes("finance")) {
      const kinds = access.finance ? ["bills", "remittances", "freights", "freightPayments"] :
        access.freight ? ["freights", "freightPayments"] : [];
      for (const kind of kinds) data[kind] = await financeRows(db, user, kind);
    }
    return data;
  });
}

// Scheduled events and the authenticated toolbar refresh share a durable claim.
// Claim before making the network request; a terminated worker cannot hold it forever.
export async function runBusinessMaintenance() {
  const claimed = await transaction(async (db) => {
    const id = "reminder-fx-scan";
    const now = Date.now();
    const last = await db.get("workerJobs", id);
    if (last && last.nextCheck > now) return false;
    await db.put("workerJobs", { id, nextCheck: now + 60_000 });
    return true;
  });
  if (!claimed) return;
  try {
    await scanReminders();
  } finally {
    await scheduledFx();
  }
}

export async function handleBusiness(request: Request, env: MailEnvironment, user: User, url: URL): Promise<Response | null> {
  const prefix = "/api/v1/";
  if (!url.pathname.startsWith(prefix)) return null;
  const route = url.pathname.slice(prefix.length);
  const parts = route.split("/").map(decodeURIComponent);
  const send = (value: unknown, status = 200) =>
    Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
  if (request.method === "GET") {
    if (parts[0] === "data" && parts.length === 2) return send(await listData(user, parts[1]));
    if (parts[0] === "detail" && parts.length === 3) return send(await detailView(user, parts[1], parts[2]));
    if (route === "search") return send(await searchView(user, url.searchParams.get("q") || ""));
    if (route === "portal-catalogue") {
      allow(user, staff);
      return send(await read((db) => customerCatalogue(db)));
    }
    if (route === "reference-rate") return send(await read(referenceRate));
    if (route === "trade/workspace") return send(await tradeWorkspace(user, url.searchParams.get("section")));
    if (route === "sales-directory") {
      allow(user, staff);
      return send(await read(async (db) => (await db.client.query(
        "SELECT id,name FROM users WHERE active=true AND role IN ('owner','manager','sales') AND ($1 <> 'sales' OR id=$2) AND ($1 <> 'manager' OR team=$3) ORDER BY name",
        [user.role, user.id, user.team ?? null],
      )).rows));
    }
    if (route === "customer-directory") {
      allow(user, ["owner"]);
      return send(await read(async (db) =>
        (await db.all("customers")).map(({ id, name }) => ({ id, name })),
      ));
    }
  }
  if (request.method === "POST" && parts[0] === "actions" && parts.length === 2) {
    if (!user.csrf || request.headers.get("x-csrf-token") !== user.csrf)
      throw new ForbiddenException("CSRF token required");
    if (parts[1] === "scan") {
      allow(user, ["owner", "manager"]);
      return send(await scanReminders(), 201);
    }
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new BadRequestException("请求内容必须是 JSON / Invalid JSON");
    }
    if (parts[1] === "mail-retry") return send(await retryNativeMail(user, body, env), 201);
    return send(await action(user, parts[1], body), 201);
  }
  if (request.method === "POST" && route === "reference/reset") throw new ForbiddenException();
  return null;
}
