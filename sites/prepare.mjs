import { execFileSync } from "node:child_process";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Copy only the deployed browser sources and the three shared business calculations.
const repo = fileURLToPath(new URL("../", import.meta.url));
const checkout = resolve(process.argv[2] || ".");
const manifestPath = join(checkout, ".openai/hosting.json");
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
if (manifest.project_id !== "appgprj_6b13e2aa19cc8191afdd655854620b6c")
  throw Error("Select the Vesta Sites checkout with its registered hosting manifest");
if (resolve(repo) === checkout) throw Error("Use the separate Sites source repository");
const paths = execFileSync("git", ["ls-files", "-z", "web", "public/products"], { cwd: repo })
  .toString().split("\0").filter(Boolean);
const files = [
  ...paths, "package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml",
  "server/commission-calculation.ts", "server/container-pricing.ts", "server/quick-entry-parser.ts",
  "sites/entry.mjs", "sites/build.mjs", "sites/worker/proxy.mjs", "sites/worker/proxy.test.mjs",
];
for (const file of files) {
  const dest = join(checkout, file);
  await mkdir(dirname(dest), { recursive: true });
  await cp(join(repo, file), dest);
}
await cp(join(repo, "sites/index.html"), join(checkout, "index.html"));
await writeFile(join(checkout, ".gitignore"), "node_modules/\ndist/\n.sites-runtime/\n.env*\n*.log\n");
delete manifest.static;
await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
