import { createHash } from "node:crypto";
import { withDatabase, read, transaction } from "./store.mjs";

const forbiddenKinds = new Set([
  "registrations",
  "resets",
  "invites",
  "accountLimits",
  "workerJobs",
]);
const base = "private-backups/";
const dayAt = (timestamp) =>
  new Date(timestamp + 8 * 3600000).toISOString().slice(0, 10);
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const validDigest = (value) => /^[0-9a-f]{64}$/.test(value);
const fileType = (key) =>
  /^IMG-[a-z0-9-]+\.webp$/.test(key)
    ? "image/webp"
    : /^CT-[a-z0-9-]+\.pdf$/.test(key)
      ? "application/pdf"
      : null;
const hasBackupData = (kind, id) =>
  !forbiddenKinds.has(kind) && !(kind === "settings" && id === "backup-status");

async function archivePart(bucket, prefix, bytes) {
  const hash = sha(bytes);
  await bucket.put(prefix + "/objects/" + hash, bytes);
  return hash;
}
async function loadPart(bucket, prefix, hash) {
  if (!validDigest(hash)) throw Error("Invalid backup object digest");
  const object = await bucket.get(prefix + "/objects/" + hash);
  if (!object) throw Error("Missing backup object");
  const bytes = new Uint8Array(await object.arrayBuffer());
  if (sha(bytes) !== hash) throw Error("Backup checksum mismatch");
  return bytes;
}
async function purgeExpired(bucket, now) {
  let cursor;
  const cutoff = dayAt(now - 30 * 86400000);
  do {
    const page = await bucket.list({ prefix: base, limit: 100, cursor });
    const expired = page.objects
      .map((o) => o.key)
      .filter((k) => {
        const date = /^private-backups\/(\d{4}-\d{2}-\d{2})\//.exec(k)?.[1];
        return date && date < cutoff;
      });
    if (expired.length) await bucket.delete(expired);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
}

async function createArchive(bucket, prefix) {
  const manifest = await read(async (db) => {
    const users = (await db.client.query("SELECT * FROM users ORDER BY id"))
      .rows;
    const userHash = await archivePart(bucket, prefix, JSON.stringify(users));
    const records = [],
      files = new Map();
    for (const { kind, id, created_at } of await db.recordIndex()) {
      if (!hasBackupData(kind, id)) continue;
      const data = (await db.recordRows(kind, id)).get(id)?.data;
      if (!data) throw Error("Record changed during backup");
      if (kind === "mails") {
        if (data.sensitive) data.body = "Private message";
        if (["queued", "sending"].includes(data.status))
          data.status = "restore-review";
      }
      const key =
        kind === "products"
          ? data.photo
          : kind === "contracts" && data.bytes
            ? data.storageFile
            : null;
      if (key && !files.has(key)) {
        if (!fileType(key)) throw Error("Invalid private object reference");
        const source = await bucket.get(key);
        if (!source) throw Error("Missing referenced private object");
        files.set(
          key,
          await archivePart(
            bucket,
            prefix,
            new Uint8Array(await source.arrayBuffer()),
          ),
        );
      }
      records.push({
        kind,
        id,
        createdAt: created_at,
        hash: await archivePart(bucket, prefix, JSON.stringify(data)),
      });
    }
    return {
      format: 1,
      users: userHash,
      records,
      files: [...files].map(([name, hash]) => ({ name, hash })),
    };
  });
  const contents = JSON.stringify(manifest);
  const file = prefix + "/manifest.json";
  await bucket.put(file, JSON.stringify({ checksum: sha(contents), contents }));
  return {
    file,
    records: manifest.records.length,
    files: manifest.files.length,
  };
}

export function runNativeBackup(env) {
  return withDatabase(env.DB, async () => {
    const day = dayAt(Date.now()),
      lease = crypto.randomUUID();
    const due = await transaction(async (db) => {
      const s = await db.get("settings", "backup-status");
      if (s?.day === day || s?.nextAttempt > Date.now()) return false;
      if (!(await db.get("settings", "installation"))) return false;
      await db.put("settings", {
        ...s,
        id: "backup-status",
        lease,
        nextAttempt: Date.now() + 10 * 60000,
      });
      return true;
    });
    if (!due) return;
    try {
      const archive = await createArchive(env.BUCKET, base + day + "/" + lease);
      await purgeExpired(env.BUCKET, Date.now());
      await transaction(async (db) => {
        const current = await db.get("settings", "backup-status");
        if (current?.lease !== lease) throw Error("Backup lease expired");
        await db.put("settings", {
          id: "backup-status",
          ...archive,
          day,
          at: new Date().toISOString(),
        });
      });
      return archive;
    } catch (error) {
      await transaction(async (db) => {
        const current = await db.get("settings", "backup-status");
        if (current?.lease === lease)
          await db.put("settings", {
            ...current,
            lease: null,
            error: "备份未完成 / Backup failed",
            nextAttempt: Date.now() + 60000,
          });
      });
      throw error;
    }
  });
}

// Operator-only. The caller supplies a migrated, offline, empty D1 and a
// dedicated R2; the running application's public router has no restore route.
export async function restoreNativeBackup(
  sourceBucket,
  manifestKey,
  destination,
) {
  if (
    !/^private-backups\/\d{4}-\d{2}-\d{2}\/[a-f0-9-]{36}\/manifest\.json$/.test(
      manifestKey,
    )
  )
    throw Error("Invalid backup key");
  const source = await sourceBucket.get(manifestKey);
  if (!source) throw Error("Missing backup manifest");
  const { checksum, contents } = JSON.parse(await source.text());
  if (sha(contents) !== checksum)
    throw Error("Backup manifest checksum mismatch");
  const manifest = JSON.parse(contents),
    prefix = manifestKey.slice(0, -"/manifest.json".length);
  if (
    manifest.format !== 1 ||
    !Array.isArray(manifest.files) ||
    !Array.isArray(manifest.records)
  )
    throw Error("Unsupported backup format");
  const users = JSON.parse(
    new TextDecoder().decode(
      await loadPart(sourceBucket, prefix, manifest.users),
    ),
  );
  if (
    !Array.isArray(users) ||
    !users.some((u) => u.active && u.role === "owner")
  )
    throw Error("Backup lacks an active owner");
  const empty = async (db) => {
    if (
      (await db.recordIndex()).length ||
      (await db.client.query("SELECT id FROM users LIMIT 1")).rowCount
    )
      throw Error("Restore requires an empty destination database");
  };
  await withDatabase(destination.DB, () => read(empty));
  if (sourceBucket === destination.BUCKET)
    throw Error("Restore requires a separate destination bucket");
  const referenced = new Set(manifest.files.map((f) => f.name));
  let cursor;
  do {
    const page = await destination.BUCKET.list({ limit: 100, cursor });
    if (page.objects.some((o) => !referenced.has(o.key)))
      throw Error("Destination bucket contains unrelated objects");
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  // The offline bucket can contain completed copies from a previous failed attempt.
  for (const { name, hash } of manifest.files) {
    const type = fileType(name);
    if (!type) throw Error("Invalid private object key");
    const bytes = await loadPart(sourceBucket, prefix, hash);
    const old = await destination.BUCKET.get(name);
    if (old) {
      if (sha(new Uint8Array(await old.arrayBuffer())) !== hash)
        throw Error("Conflicting destination object");
    } else {
      const result = await destination.BUCKET.put(name, bytes, {
        httpMetadata: { contentType: type },
        onlyIf: { etagDoesNotMatch: "*" },
      });
      if (!result) throw Error("Destination object changed during restore");
    }
  }
  await withDatabase(destination.DB, () =>
    transaction(async (db) => {
      await empty(db);
      for (const u of users)
        await db.client.query(
          "INSERT INTO users(id,username,name,role,customer,password,email,team,active) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
          [
            u.id,
            u.username,
            u.name,
            u.role,
            u.customer,
            u.password,
            u.email,
            u.team,
            u.active,
          ],
        );
      const seen = new Set();
      for (const record of manifest.records) {
        const { kind, id, createdAt, hash } = record,
          key = JSON.stringify([kind, id]);
        if (
          !hasBackupData(kind, id) ||
          seen.has(key) ||
          !Number.isFinite(Date.parse(createdAt))
        )
          throw Error("Invalid backup record index");
        seen.add(key);
        const data = JSON.parse(
          new TextDecoder().decode(await loadPart(sourceBucket, prefix, hash)),
        );
        if (data.id !== id) throw Error("Restored record identity mismatch");
        const photoOrContract =
          kind === "products"
            ? data.photo
            : kind === "contracts" && data.bytes
              ? data.storageFile
              : null;
        if (photoOrContract && !referenced.has(photoOrContract))
          throw Error("Unarchived private object");
        await db.restoreRecord(kind, data, createdAt);
      }
    }),
  );
  return {
    users: users.length,
    records: manifest.records.length,
    files: manifest.files.length,
  };
}
