import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { parse } from "dotenv";
import { z } from "zod";

if (process.getuid?.() !== 0) throw Error("Run initialization as root");
const env = parse(readFileSync("/etc/vesta/runtime.env"));
const url = new URL(env.DATABASE_URL);
if (
  url.hostname !== "127.0.0.1" ||
  url.username !== "vesta" ||
  url.pathname !== "/vesta_operations" ||
  !/^[A-Za-z0-9_-]{32,}$/.test(url.password)
)
  throw Error("Expected the deployment-specific local database configuration");
const admin = z
  .object({
    username: z.string().regex(/^[a-z][a-z0-9_-]{2,39}$/),
    password: z.string().min(12),
    email: z.email(),
  })
  .parse(JSON.parse(readFileSync("/etc/vesta/admin.json", "utf8")));
function sql(statement) {
  const result = spawnSync(
    "runuser",
    ["-u", "postgres", "--", "psql", "-X", "-At", "-v", "ON_ERROR_STOP=1"],
    { input: statement, encoding: "utf8" },
  );
  if (result.status !== 0)
    throw Error("Database provisioning failed; no credentials printed");
  return result.stdout.trim();
}
if (!sql("SELECT 1 FROM pg_roles WHERE rolname='vesta';"))
  sql(
    `CREATE ROLE vesta LOGIN PASSWORD '${url.password}' NOSUPERUSER NOCREATEDB NOCREATEROLE;`,
  );
if (!sql("SELECT 1 FROM pg_database WHERE datname='vesta_operations';"))
  sql("CREATE DATABASE vesta_operations OWNER vesta;");
// The existing operations initializer rejects every non-empty business database.
const result = spawnSync(
  "runuser",
  [
    "-u",
    "vesta",
    "--",
    "/usr/local/bin/node",
    "scripts/operations.mjs",
    "init",
  ],
  {
    cwd: process.cwd(),
    stdio: "inherit",
    env: {
      ...process.env,
      ...env,
      HOME: "/var/lib/vesta",
      VESTA_ADMIN_USERNAME: admin.username,
      VESTA_ADMIN_PASSWORD: admin.password,
      VESTA_ADMIN_EMAIL: admin.email,
    },
  },
);
if (result.status !== 0)
  throw Error("Operating workspace initialization failed");
console.log(
  "Initialized operating workspace. Remove the private admin.json after verifying login.",
);
