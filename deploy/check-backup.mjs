import assert from "node:assert/strict";
import { readFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { parse } from "dotenv";
import pg from "pg";

if (process.getuid?.() !== 0)
  throw Error("Run the isolated recovery check as root");
const env = {
  ...process.env,
  ...parse(readFileSync("/etc/vesta/runtime.env")),
  HOME: "/var/lib/vesta",
};
const targetName = "vesta_restore_check_" + Date.now();
const targetUploads = "/var/lib/vesta/" + targetName;
const run = (command, args, extraEnv = env) => {
  const result = spawnSync(command, args, { encoding: "utf8", env: extraEnv });
  if (result.status !== 0)
    throw Error("Recovery check subprocess failed; private output not printed");
  return result.stdout.trim();
};
const backupName = run("runuser", [
  "-u",
  "vesta",
  "--",
  "/usr/local/bin/node",
  "scripts/operations.mjs",
  "backup",
]);
assert.match(backupName, /^vesta-[a-zA-Z0-9.-]+\.json$/);
const file = env.BACKUP_DIR + "/" + backupName;
const archive = JSON.parse(readFileSync(file, "utf8"));
assert.ok(
  createHash("sha256").update(archive.payload).digest("hex") === archive.sha256,
  "Backup digest mismatch",
);
const payload = JSON.parse(archive.payload);
const targetUrl = new URL(env.DATABASE_URL);
targetUrl.pathname = "/" + targetName;
let created = false;
const client = new pg.Client({ connectionString: targetUrl.href });
const canonical = (value) =>
  JSON.stringify(value, function (key, item) {
    return item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((k) => [k, item[k]]),
        )
      : item;
  });
try {
  run("runuser", [
    "-u",
    "postgres",
    "--",
    "createdb",
    "--owner=vesta",
    targetName,
  ]);
  created = true;
  run("install", [
    "-d",
    "-o",
    "vesta",
    "-g",
    "vesta",
    "-m",
    "700",
    targetUploads,
  ]);
  run(
    "runuser",
    [
      "-u",
      "vesta",
      "--",
      "/usr/local/bin/node",
      "scripts/operations.mjs",
      "restore",
      file,
    ],
    { ...env, DATABASE_URL: targetUrl.href, UPLOAD_DIR: targetUploads },
  );
  await client.connect();
  const users = (await client.query("SELECT * FROM users ORDER BY id")).rows;
  assert.ok(
    canonical(users) === canonical(payload.users),
    "Restored users differ",
  );
  for (const record of payload.records) {
    const restored = (
      await client.query("SELECT data FROM records WHERE kind=$1 AND id=$2", [
        record.kind,
        record.id,
      ])
    ).rows[0]?.data;
    const expected = structuredClone(record.data);
    if (["resets", "registrations", "invites"].includes(record.kind))
      expected.used = true;
    if (
      record.kind === "mails" &&
      ["queued", "sending"].includes(expected.status)
    )
      expected.status = "restore-review";
    assert.ok(
      canonical(restored) === canonical(expected),
      "Restored record differs",
    );
  }
  assert.equal(
    (await client.query("SELECT count(*)::int AS n FROM sessions")).rows[0].n,
    0,
  );
  for (const attachment of payload.files) {
    const bytes = readFileSync(targetUploads + "/" + attachment.name);
    assert.ok(
      createHash("sha256").update(bytes).digest("hex") === attachment.sha256,
      "Restored attachment differs",
    );
  }
  console.log(
    `PASS: isolated restore verified ${users.length} user(s), ${payload.records.length} records, ${payload.files.length} attachments, and no restored sessions.`,
  );
  console.log("Verified backup: " + backupName);
} finally {
  await client.end().catch(() => {});
  if (created) run("runuser", ["-u", "postgres", "--", "dropdb", targetName]);
  rmSync(targetUploads, { recursive: true, force: true });
}
