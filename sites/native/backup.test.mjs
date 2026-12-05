import assert from "node:assert/strict";
import test from "node:test";
import { createTestDb } from "./testing/d1.mjs";
import { runNativeBackup, restoreNativeBackup } from "./backup.mjs";
import { read, transaction, withDatabase } from "./store.mjs";
import { hashPassword, login, authenticate } from "./auth-lib.mjs";

test("daily D1 and R2 snapshot restores users, records and private files only to an empty installation", async () => {
  const a = await createTestDb(),
    b = await createTestDb();
  const src = { DB: a.db, BUCKET: a.bucket },
    dst = { DB: b.db, BUCKET: b.bucket };
  const fileName = "IMG-a123.webp",
    pdf = "CT-b123.pdf";
  try {
    const original = await withDatabase(a.db, async () => {
      await transaction(async (s) => {
        await s.client.query(
          "INSERT INTO users(id,username,name,role,password) VALUES($1,$1,$2,$3,$4)",
          ["owner", "Fictional", "owner", await hashPassword("fiction-only")],
        );
        await s.put("settings", { id: "installation", mode: "operations" });
        await s.put("products", { id: "P", photo: fileName });
        await s.put("contracts", { id: "C", storageFile: pdf, bytes: 22 });
        for (const kind of ["resets", "invites", "registrations"])
          await s.put(kind, { id: "fixture-code", used: false });
        await s.put("mails", {
          id: "M",
          sensitive: true,
          body: "fixture-sensitive-mail",
          status: "queued",
        });
      });
      return login("owner", "fiction-only");
    });
    await a.bucket.put(fileName, "fictional-photo");
    await a.bucket.put(pdf, "fixture-contract-bytes");
    const runs = await Promise.all([
      runNativeBackup(src),
      runNativeBackup(src),
    ]);
    const backups = runs.filter(Boolean);
    assert.equal(backups.length, 1);
    const archive = backups[0];
    assert.equal(archive.files, 2);
    const status = await withDatabase(a.db, () =>
      read((s) => s.get("settings", "backup-status")),
    );
    assert.equal(status.file, archive.file);
    const manifest = JSON.parse(
      JSON.parse(await (await a.bucket.get(archive.file)).text()).contents,
    );
    assert.equal(
      manifest.records.some((r) =>
        ["resets", "registrations", "invites"].includes(r.kind),
      ),
      false,
    );
    await a.bucket.put(fileName, "changed after backup");
    const counts = await restoreNativeBackup(a.bucket, archive.file, dst);
    assert.equal(counts.users, 1);
    assert.equal(
      await (await b.bucket.get(fileName)).text(),
      "fictional-photo",
    );
    assert.equal(
      await (await b.bucket.get(pdf)).text(),
      "fixture-contract-bytes",
    );
    await withDatabase(b.db, async () => {
      await assert.rejects(
        authenticate(original.token),
        (e) => e.status === 401,
      );
      assert.equal((await login("owner", "fiction-only")).user.role, "owner");
      assert.equal(
        (await read((s) => s.get("mails", "M"))).status,
        "restore-review",
      );
      assert.equal(
        (await read((s) => s.get("mails", "M"))).body,
        "Private message",
      );
      assert.equal((await read((s) => s.get("products", "P"))).photo, fileName);
    });
    await assert.rejects(
      restoreNativeBackup(a.bucket, archive.file, dst),
      /empty destination/,
    );
  } finally {
    await a.close();
    await b.close();
  }
});

test("altered R2 backup data leaves a fresh target database empty", async () => {
  const a = await createTestDb(),
    b = await createTestDb();
  try {
    await withDatabase(a.db, () =>
      transaction(async (s) => {
        await s.client.query(
          "INSERT INTO users(id,username,name,role,password) VALUES($1,$1,$1,$2,$3)",
          ["owner", "owner", "fixture"],
        );
        await s.put("settings", { id: "installation", mode: "operations" });
      }),
    );
    const archive = await runNativeBackup({ DB: a.db, BUCKET: a.bucket });
    const manifest = JSON.parse(
      JSON.parse(await (await a.bucket.get(archive.file)).text()).contents,
    );
    await a.bucket.put(
      archive.file.replace(
        /manifest\.json$/,
        "objects/" + manifest.records[0].hash,
      ),
      "invalid",
    );
    await assert.rejects(
      restoreNativeBackup(a.bucket, archive.file, {
        DB: b.db,
        BUCKET: b.bucket,
      }),
      /checksum mismatch/,
    );
    assert.equal(
      (await b.db.prepare("SELECT count(*) n FROM users").first()).n,
      0,
    );
    assert.equal(
      (await b.db.prepare("SELECT count(*) n FROM records").first()).n,
      0,
    );
  } finally {
    await a.close();
    await b.close();
  }
});
