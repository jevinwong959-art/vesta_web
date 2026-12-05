// Run inside the dedicated Sites checkout with its own index.html and hosting manifest.
import { readdir, readFile, mkdir, copyFile } from "node:fs/promises";
import path from "node:path";
import { build } from "vite";
import react from "@vitejs/plugin-react";

const manifest = JSON.parse(await readFile(".openai/hosting.json", "utf8"));
if (!manifest.project_id || manifest.static) throw Error("Expected an identified Worker checkout");
const webDir = path.resolve(".sites-runtime/web");
await build({
  configFile: false,
  plugins: [react()],
  build: { outDir: webDir, emptyOutDir: true, sourcemap: false },
});

const assets = {};
for (const name of await readdir(webDir, { recursive: true })) {
  const url = "/" + name.split(path.sep).join("/");
  if (url === "/index.html" || /^\/assets\/[\w.-]+\.(js|css)$/.test(url)
      || /^\/products\/[\w-]+\.svg$/.test(url))
    assets[url] = await readFile(path.join(webDir, name), "utf8");
}
await build({
  configFile: false,
  publicDir: false,
  plugins: [{
    name: "vesta-worker-assets",
    resolveId(id) { if (id === "virtual:vesta-assets") return "\0vesta-assets"; },
    load(id) { if (id === "\0vesta-assets") return "export default " + JSON.stringify(assets); },
  }],
  build: {
    outDir: "dist/server",
    emptyOutDir: true,
    target: "es2022",
    lib: { entry: "sites/entry.mjs", formats: ["es"], fileName: () => "index.js" },
  },
});
await mkdir("dist/.openai", { recursive: true });
await copyFile(".openai/hosting.json", "dist/.openai/hosting.json");
