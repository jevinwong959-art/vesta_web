import {
  mkdir,
  readFile,
  writeFile,
  rename,
  readdir,
  unlink,
  stat,
} from "node:fs/promises";
import { resolve, basename } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { collectLegacyIssues, migrate, transaction } from "./db";
import { chinaDay } from "./fx-provider";

const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const backups = () => resolve(process.env.BACKUP_DIR || ".local/backups");
const uploads = () => resolve(process.env.UPLOAD_DIR || ".local/uploads");
type BlobRow = { name: string; sha256: string; bytes: string };
const filename = /^(CT-[a-z0-9-]+\.pdf|IMG-[a-z0-9-]+\.webp)$/;
export async function backup() {
  const name =
    "vesta-" +
    new Date().toISOString().replaceAll(":", "-") +
    "-" +
    randomUUID() +
    ".json";
  await mkdir(backups(), { recursive: true });
  await transaction(async (db) => {
    const users = (await db.client.query("SELECT * FROM users ORDER BY id"))
      .rows;
    const records = (
      await db.client.query(
        "SELECT kind,id,data,created_at FROM records ORDER BY kind,id",
      )
    ).rows;
    const files: BlobRow[] = [];
    const names = new Set<string>();
    for (const { kind, data } of records) {
      if (kind === "contracts" && data.bytes)
        names.add(data.storageFile || data.id + ".pdf");
      if (kind === "products" && data.photo) names.add(data.photo);
    }
    for (const file of names) {
      if (!filename.test(file)) throw Error("Invalid attachment name");
      const bytes = await readFile(resolve(uploads(), file));
      files.push({
        name: file,
        sha256: sha(bytes),
        bytes: bytes.toString("base64"),
      });
    }
    const schemaVersion = (
      await db.client.query(
        "SELECT max(version) AS version FROM schema_migrations",
      )
    ).rows[0].version;
    const payload = JSON.stringify({
      version: 1,
      schemaVersion,
      users,
      records,
      files,
    });
    const temp = resolve(backups(), name + ".partial");
    await writeFile(
      temp,
      JSON.stringify({ sha256: sha(Buffer.from(payload)), payload }),
      { flag: "wx", mode: 0o600 },
    );
    await rename(temp, resolve(backups(), name));
    await db.put("settings", {
      id: "backup-status",
      day: chinaDay(),
      at: new Date().toISOString(),
      file: name,
      records: records.length,
      files: files.length,
    });
  });
  for (const file of await readdir(backups())) {
    if (!/^vesta-\d{4}-\d\d-\d\dT[\dZ.-]+-[a-f0-9-]{36}\.json$/.test(file))
      continue;
    const path = resolve(backups(), file);
    if ((await stat(path)).mtimeMs < Date.now() - 30 * 86400000)
      await unlink(path);
  }
  return name;
}
export async function dailyBackup() {
  const due = await transaction(async (db) => {
    const s = await db.get("settings", "backup-status");
    return s?.day !== chinaDay() && (!s?.retry || s.retry < Date.now());
  });
  if (due)
    try {
      await backup();
    } catch (e) {
      await transaction((db) =>
        db.put("settings", {
          id: "backup-status",
          error: (e as Error).message,
          retry: Date.now() + 3600000,
          at: new Date().toISOString(),
        }),
      );
      throw e;
    }
}
export async function restore(file: string) {
  if (!process.env.DATABASE_URL || !process.env.UPLOAD_DIR)
    throw Error("Set a separate empty DATABASE_URL and UPLOAD_DIR for restore");
  const archive = JSON.parse(await readFile(file, "utf8"));
  if (sha(Buffer.from(archive.payload)) !== archive.sha256)
    throw Error("Backup checksum mismatch");
  const payload = JSON.parse(archive.payload);
  if (payload.version !== 1) throw Error("Unsupported backup version");
  for (const f of payload.files as BlobRow[])
    if (
      basename(f.name) !== f.name ||
      !filename.test(f.name) ||
      sha(Buffer.from(f.bytes, "base64")) !== f.sha256
    )
      throw Error("Attachment checksum mismatch");
  await migrate();
  await mkdir(uploads(), { recursive: true });
  const created: string[] = [];
  try {
    await transaction(async (db) => {
      if (
        (await readdir(uploads())).length ||
        (
          await db.client.query(
            "SELECT 1 FROM users UNION ALL SELECT 1 FROM records LIMIT 1",
          )
        ).rowCount
      )
        throw Error(
          "Restore requires empty target database and attachment directory",
        );
      for (const u of payload.users)
        await db.client.query(
          "INSERT INTO users(id,username,name,role,customer,password,team,email,active) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
          [
            u.id,
            u.username,
            u.name,
            u.role,
            u.customer,
            u.password,
            u.team || "default",
            u.email,
            u.active,
          ],
        );
      for (const r of payload.records) {
        if (["resets", "registrations", "invites"].includes(r.kind))
          r.data.used = true;
        if (r.kind === "mails" && ["queued", "sending"].includes(r.data.status))
          r.data.status = "restore-review";
        await db.client.query(
          "INSERT INTO records(kind,id,data,created_at) VALUES($1,$2,$3,$4)",
          [r.kind, r.id, r.data, r.created_at],
        );
      }

      if (
        (payload.schemaVersion ??
          (payload.users.some((u: any) => !("team" in u)) ? 1 : 4)) < 4
      ) {
        await collectLegacyIssues(db);
      }
      for (const f of payload.files as BlobRow[]) {
        const path = resolve(uploads(), f.name);
        await writeFile(path, Buffer.from(f.bytes, "base64"), {
          flag: "wx",
          mode: 0o600,
        });
        created.push(path);
      }
      await db.audit("system", "restore-backup", archive.sha256);
    });
  } catch (e) {
    for (const path of created) await unlink(path);
    throw e;
  }
  return {
    users: payload.users.length,
    records: payload.records.length,
    files: payload.files.length,
  };
}
