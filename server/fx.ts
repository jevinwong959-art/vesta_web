import { BadRequestException } from "@nestjs/common";
import { read, transaction, uid, Store, RecordData } from "./db";
import { chinaDay, queryReferenceRate } from "./fx-provider";
export { chinaDay } from "./fx-provider";
export const stale = (r: RecordData, now = new Date()) =>
  Math.floor((Date.parse(chinaDay(now)) - Date.parse(r.date)) / 86400000) > 7;
const demoRatesAllowed = () =>
  process.env.VESTA_MODE !== "operations" &&
  process.env.NODE_ENV !== "production";

function validRate(r: RecordData) {
  const timestamp = Date.parse(r.date);
  return (
    !r.invalid &&
    Number.isFinite(timestamp) &&
    new Date(timestamp).toISOString().slice(0, 10) === r.date &&
    r.date <= chinaDay() &&
    Number.isFinite(Number(r.rate)) &&
    Number(r.rate) > 0
  );
}
export const isQueriedRate = (r: RecordData) =>
  !r.manual &&
  !r.simulated &&
  r.base === "USD" &&
  r.quote === "CNY" &&
  Number.isFinite(Date.parse(r.fetchedAt)) &&
  validRate(r);

export const isDemoRate = (r: RecordData) =>
  demoRatesAllowed() &&
  r.simulated &&
  !r.manual &&
  (!r.base || r.base === "USD") &&
  (!r.quote || r.quote === "CNY") &&
  validRate(r);

const byQueryTime = (a: RecordData, b: RecordData) =>
  String(b.fetchedAt || b.date).localeCompare(String(a.fetchedAt || a.date)) ||
  String(b.date).localeCompare(String(a.date)) ||
  b.id.localeCompare(a.id);

export async function latestRate(db: Store, status?: RecordData | null) {
  const lastCheck =
    status === undefined ? await db.get("settings", "fx-status") : status;
  // Repeated successful queries may reuse an existing immutable rate version.
  if (lastCheck?.rateId) {
    const rate = await db.get("rates", lastCheck.rateId);
    if (rate && isQueriedRate(rate)) return rate;
  }
  const versions = (await db.all("rates")).sort(byQueryTime);
  return versions.find(isQueriedRate) || versions.find(isDemoRate);
}

export async function referenceRate(db: Store) {
  const status = await db.get("settings", "fx-status");
  const version = await latestRate(db, status || null);
  return {
    id: version?.id ?? null,
    base: "USD",
    quote: "CNY",
    rate: version?.rate ?? null,
    date: version?.date ?? null,
    source: version?.source ?? null,
    fetchedAt:
      (version && version.id === status?.rateId && status.successAt) ||
      version?.fetchedAt ||
      null,
    simulated: Boolean(version?.simulated),
    stale: Boolean(version && stale(version)),
    updateFailed: Boolean(status?.error),
  };
}
let refreshing: Promise<RecordData> | undefined;
export function refreshRates(actor: string): Promise<RecordData> {
  if (refreshing) return refreshing;
  refreshing = fetchRate(actor).finally(() => {
    refreshing = undefined;
  });
  return refreshing;
}
async function fetchRate(actor: string) {
  let lastError = "汇率服务暂不可用";
  try {
    const raw = await queryReferenceRate();
    return await transaction(async (db) => {
      const source = "Frankfurter v2 · blended reference";
      const existing = (await db.all("rates")).find(
        (r) =>
          r.source === source &&
          !r.invalid &&
          !r.simulated &&
          !r.manual &&
          r.base === "USD" &&
          r.quote === "CNY" &&
          r.date === raw.date &&
          r.rate === String(raw.rate),
      );
      const value =
        existing ||
        (await db.put("rates", {
          id: uid("FX"),
          base: "USD",
          quote: "CNY",
          rate: String(raw.rate),
          source,
          date: raw.date,
          fetchedAt: new Date().toISOString(),
          simulated: false,
          requestedDate: raw.requestedDate,
        }));
      const checkedAt = new Date().toISOString();
      await db.put("settings", {
        id: "fx-status",
        checkedAt,
        successAt: checkedAt,
        successDay: chinaDay(),
        successSlot: scheduleSlot(),
        error: null,
        requestedDate: raw.requestedDate,
        dataDate: raw.date,
        rateId: value.id,
        attempts: raw.attempts,
      });
      await db.audit(actor, "refresh reference exchange rate", value.id);
      return value;
    });
  } catch (e) {
    lastError = (e as Error).message;
  }
  await transaction(async (db) =>
    db.put("settings", {
      ...(await db.get("settings", "fx-status")),
      id: "fx-status",
      checkedAt: new Date().toISOString(),
      error: lastError,
    }),
  );
  throw new BadRequestException(`汇率查询失败，保留已有版本：${lastError}`);
}
export function scheduleSlot(date = new Date()) {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Shanghai",
      hour: "2-digit",
      hour12: false,
    }).format(date),
  );
  return `${chinaDay(date)}:${hour >= 9 ? "after09" : "startup"}`;
}
export async function scheduledFx() {
  if (process.env.FX_AUTO === "false") return;
  const status = await read((db) => db.get("settings", "fx-status"));
  if (!status?.error && status?.successSlot === scheduleSlot()) return;
  if (
    status?.error &&
    status?.checkedAt &&
    Date.now() - Date.parse(status.checkedAt) < 60 * 60 * 1000
  )
    return;
  try {
    await refreshRates("scheduler");
  } catch {
    /* persisted failure is visible in UI */
  }
}
