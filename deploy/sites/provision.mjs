import { spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import {
  chmodSync,
  existsSync,
  lstatSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { parse } from "dotenv";
import { z } from "zod";

const service = "vesta-sites-760";
const user = service;
const db = "vesta_sites_760";
const config = "/etc/" + service;
const home = "/var/lib/" + service;
const root = "/opt/" + service;
const nginx = "/etc/nginx/sites-available/vesta";
const include = "include " + config + "/nginx-location.conf;";
const release = realpathSync(process.cwd());
const origin = process.argv[2];
const adminEmail = process.argv[3];
const node = "/usr/local/bin/node";
const cleanEnv = {
  PATH: "/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
  LANG: "C.UTF-8",
};
const secret = () => randomBytes(32).toString("hex");
const read = (file) => readFileSync(file, "utf8");
const fail = (message) => {
  throw Error(message);
};

function run(
  program,
  args,
  { input, env = cleanEnv, cwd = "/", optional = false } = {},
) {
  const result = spawnSync(program, args, {
    input,
    env,
    cwd,
    encoding: "utf8",
  });
  if (result.status === 0) return result.stdout.trim();
  if (optional && !result.error) return null;
  fail(
    "Command failed: " + program + " (private arguments and output suppressed)",
  );
}
function replace(file, content, mode = 0o600) {
  const temp = file + "." + randomUUID();
  writeFileSync(temp, content, { mode, flag: "wx" });
  chmodSync(temp, mode);
  renameSync(temp, file);
}
function secretFile(file) {
  const info = lstatSync(file);
  if (!info.isFile() || info.uid !== 0 || info.mode & 0o077)
    fail("Expected root-only regular file: " + file);
  return read(file);
}
function sql(statement, database = "postgres") {
  return run(
    "runuser",
    [
      "-u",
      "postgres",
      "--",
      "psql",
      "-X",
      "-Atq",
      "-v",
      "ON_ERROR_STOP=1",
      "-d",
      database,
    ],
    { input: statement },
  );
}
function selectRelease(path) {
  const temp = root + "/.activate-" + randomUUID();
  symlinkSync(path, temp);
  renameSync(temp, root + "/current");
}
export function nginxConfig(source) {
  const listen = /^([ \t]*)listen 443 ssl;[ \t]*$/gm;
  if (
    source.match(listen)?.length !== 1 ||
    !/listen 443 ssl;\s*server_name www\.vestaww\.shop;/.test(source) ||
    !/location \/ \{\s*proxy_pass http:\/\/127\.0\.0\.1:3100;/.test(source)
  )
    fail(
      "HTTPS vhost differs from the supported Vesta layout; inspect the active vhost",
    );
  if (source.includes(include)) return source;
  return source.replace(
    /(listen 443 ssl;\s*server_name www\.vestaww\.shop;)/,
    "$1\n    " + include,
  );
}
function operations(action, env, path = release) {
  return run(
    "runuser",
    ["-u", user, "--", node, "scripts/operations.mjs", action],
    { env: { ...cleanEnv, HOME: home, ...env }, cwd: path },
  );
}
export function checkedOrigin(value) {
  const url = new URL(value);
  if (
    url.origin !== value ||
    url.protocol !== "https:" ||
    url.port ||
    !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(url.hostname) ||
    ["www.vestaww.shop", "vestaww.shop"].includes(url.hostname)
  )
    fail("Supply the exact HTTPS origin of the new Site");
  return url;
}
async function health() {
  for (let i = 0; i < 30; i++) {
    try {
      const pid = run("systemctl", [
        "show",
        service,
        "-p",
        "MainPID",
        "--value",
      ]);
      const socket = run("ss", ["-H", "-ltnp", "sport", "=", ":3176"]);
      if (
        !/^[1-9]\d*$/.test(pid) ||
        !socket.includes("127.0.0.1:3176 ") ||
        socket.includes("\n") ||
        !socket.includes("pid=" + pid + ",")
      )
        throw Error("Awaiting the independent service on its loopback socket");
      const result = await fetch("http://127.0.0.1:3176/api/v1/health", {
        signal: AbortSignal.timeout(1500),
      });
      const data = await result.json();
      if (
        result.ok &&
        data.mode === "operations" &&
        data.database === "PostgreSQL"
      )
        return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  fail("Independent service failed its operating health check");
}

async function provision() {
  if (process.getuid?.() !== 0 || process.platform !== "linux")
    fail("Run as root on the existing Ubuntu origin");
  const site = checkedOrigin(origin);
  if (
    !release.startsWith(root + "/releases/") ||
    !/^[a-zA-Z0-9_.-]+$/.test(release.slice((root + "/releases/").length)) ||
    statSync(release).uid !== 0 ||
    statSync(release).mode & 0o022
  )
    fail("Use a root-owned, non-writable release under " + root + "/releases");
  for (const path of [
    "dist/server/main.js",
    "dist/web/index.html",
    "scripts/operations.mjs",
    "deploy/sites/nginx-location.conf.template",
    "deploy/sites/vesta-sites-760.service",
  ])
    if (!statSync(release + "/" + path).isFile()) fail("Incomplete release");
  if (realpathSync("/etc/nginx/sites-enabled/vesta") !== nginx)
    fail("Unexpected active vhost");
  const vhost = read(nginx);
  const nextVhost = nginxConfig(vhost);
  const current = root + "/current";
  const previous = existsSync(current) ? realpathSync(current) : null;
  if (previous && !previous.startsWith(root + "/releases/"))
    fail("Unexpected previous release");
  if (!previous && run("ss", ["-H", "-ltnp", "sport", "=", ":3176"]))
    fail("Loopback port already occupied");

  process.umask(0o077);
  run("install", ["-d", "-m", "700", "-o", "root", "-g", "root", config]);
  const entry = run("getent", ["passwd", user], { optional: true });
  if (!entry) {
    run("useradd", [
      "--system",
      "--user-group",
      "--create-home",
      "--home-dir",
      home,
      "--shell",
      "/usr/sbin/nologin",
      user,
    ]);
  } else if (
    entry.split(":")[5] !== home ||
    entry.split(":")[6] !== "/usr/sbin/nologin" ||
    run("id", ["-gn", user]) !== user
  )
    fail("Conflicting Linux user");
  run("install", [
    "-d",
    "-m",
    "700",
    "-o",
    user,
    "-g",
    user,
    home,
    home + "/uploads",
    home + "/backups",
  ]);

  const mail = parse(secretFile("/etc/vesta/runtime.env"));
  if (
    !z.email().safeParse(mail.MAIL_FROM).success ||
    !/^smtps?:\/\/[^\s"'\\]+$/.test(mail.SMTP_URL)
  )
    fail("Existing SMTP settings are invalid");
  const runtimeFile = config + "/runtime.env";
  const saved = existsSync(runtimeFile) ? parse(secretFile(runtimeFile)) : null;
  const roleExists =
    sql("SELECT 1 FROM pg_roles WHERE rolname='vesta_sites_760'") === "1";
  const owner = sql(
    "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname='vesta_sites_760'",
  );
  if ((!saved && (roleExists || owner)) || (owner && owner !== db))
    fail("Database ownership conflict");
  const password = saved ? new URL(saved.DATABASE_URL).password : secret();
  const databaseUrl =
    "postgresql://" + db + ":" + password + "@127.0.0.1:5432/" + db;
  if (
    !/^[0-9a-f]{64}$/.test(password) ||
    (saved &&
      (saved.DATABASE_URL !== databaseUrl || saved.SITE_ORIGIN !== origin))
  )
    fail("Existing environment belongs to another database or Site");
  const env = {
    NODE_ENV: "production",
    VESTA_MODE: "operations",
    PORT: "3176",
    SITE_ORIGIN: origin,
    TRUST_LOOPBACK_PROXY: "true",
    EXTERNAL_DATABASE: "true",
    DATABASE_URL: databaseUrl,
    UPLOAD_DIR: home + "/uploads",
    BACKUP_DIR: home + "/backups",
    CHROMIUM_PATH: "/usr/bin/google-chrome-stable",
    FX_AUTO: "true",
    SMTP_URL: mail.SMTP_URL,
    MAIL_FROM: mail.MAIL_FROM,
  };
  replace(
    runtimeFile,
    Object.entries(env)
      .map(([k, v]) => k + "=" + v + "\n")
      .join(""),
  );
  if (!roleExists)
    sql(
      "CREATE ROLE vesta_sites_760 LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '" +
        password +
        "'",
    );
  if (
    sql(
      "SELECT rolcanlogin AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls) FROM pg_roles WHERE rolname='vesta_sites_760'",
    ) !== "t" ||
    sql(
      "SELECT count(*) FROM pg_auth_members WHERE member = 'vesta_sites_760'::regrole",
    ) !== "0"
  )
    fail("Unexpected PostgreSQL role privileges");
  if (!owner) sql("CREATE DATABASE vesta_sites_760 OWNER vesta_sites_760");
  sql("REVOKE ALL ON DATABASE vesta_sites_760 FROM PUBLIC");

  const marker =
    sql("SELECT to_regclass('public.records') IS NOT NULL", db) === "t" &&
    sql(
      "SELECT 1 FROM records WHERE kind='settings' AND id='installation' AND data->>'mode'='operations'",
      db,
    ) === "1";
  if (!marker) {
    const file = config + "/admin.json";
    if (!existsSync(file)) {
      if (!z.email().safeParse(adminEmail).success)
        fail("New installation requires an administrator email");
      replace(
        file,
        JSON.stringify({
          username: "vesta_admin",
          password: secret(),
          email: adminEmail,
        }) + "\n",
      );
    }
    const admin = JSON.parse(secretFile(file));
    if (adminEmail && admin.email !== adminEmail)
      fail("Bootstrap address differs from requested address");
    operations("init", {
      ...env,
      VESTA_ADMIN_USERNAME: admin.username,
      VESTA_ADMIN_PASSWORD: admin.password,
      VESTA_ADMIN_EMAIL: admin.email,
    });
  }
  if (previous && previous !== release) operations("backup", env, previous);

  const keyFile = config + "/gateway.key";
  if (!existsSync(keyFile)) replace(keyFile, secret() + "\n");
  const key = secretFile(keyFile).trim();
  if (!/^[0-9a-f]{64}$/.test(key)) fail("Invalid gateway key format");
  const location = read("deploy/sites/nginx-location.conf.template")
    .replace("GATEWAY_KEY", key)
    .replace("SITE_HOST", site.hostname);
  replace(config + "/nginx-location.conf", location);
  const unit = release + "/deploy/sites/" + service + ".service";
  run("systemd-analyze", ["verify", unit]);
  replace("/etc/systemd/system/" + service + ".service", read(unit), 0o644);
  run("systemctl", ["daemon-reload"]);

  if (nextVhost !== vhost)
    replace(nginx, nextVhost, statSync(nginx).mode & 0o777);
  try {
    run("nginx", ["-t", "-q"]);
    selectRelease(release);
    run("systemctl", ["restart", service]);
    await health();
    run("systemctl", ["enable", service]);
    run("systemctl", ["reload", "nginx"]);
    // Test through local TLS, preserving the existing virtual host and cert checks.
    const url = "https://www.vestaww.shop/_vesta_sites_760/api/v1/health";
    const args = [
      "--silent",
      "--show-error",
      "--max-time",
      "10",
      "--resolve",
      "www.vestaww.shop:443:127.0.0.1",
    ];
    if (
      run("curl", [...args, "-o", "/dev/null", "-w", "%{http_code}", url]) !==
        "404" ||
      JSON.parse(
        run("curl", [...args, "-f", "--config", "-", url], {
          input: 'header = "X-Vesta-Sites-Key: ' + key + '"\n',
        }),
      ).mode !== "operations"
    )
      fail("Origin gateway validation failed");
  } catch (error) {
    if (nextVhost !== vhost) {
      replace(nginx, vhost, statSync(nginx).mode & 0o777);
      run("nginx", ["-t", "-q"]);
      run("systemctl", ["reload", "nginx"]);
    }
    if (previous && previous !== release) {
      selectRelease(previous);
      run("systemctl", ["restart", service]);
    } else if (!previous) {
      run("systemctl", ["disable", "--now", service]);
      if (existsSync(current)) unlinkSync(current);
    }
    throw error;
  }
  console.log(
    "Independent service healthy; authenticated HTTPS gateway verified.",
  );
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  try {
    await provision();
  } catch (error) {
    // Runtime/library errors can contain private input. Only controlled messages reach logs.
    const own = error.stack?.split("\n")[1]?.includes("at fail ");
    console.error(
      own
        ? error.message
        : "Provisioning failed. Inspect the private origin configuration.",
    );
    process.exitCode = 1;
  }
