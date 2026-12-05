// Run inside the dedicated Sites checkout with its own index.html and hosting manifest.
import { readdir, readFile, mkdir, copyFile } from "node:fs/promises";
import path from "node:path";
import { build, normalizePath } from "vite";
import react from "@vitejs/plugin-react";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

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
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
    "process.env.VESTA_MODE": JSON.stringify("operations"),
    "process.env.REFERENCE_DATE": "undefined",
    "process.env.FX_AUTO": JSON.stringify("true"),
  },
  plugins: [{
    name: "vesta-worker-assets",
    enforce: "pre",
    resolveId(id, importer) {
      if (id === "virtual:vesta-assets") return "\0vesta-assets";
      if (id === "@nestjs/common") return normalizePath(path.resolve("sites/native/errors.mjs"));
      if (id === "exceljs") return normalizePath(require.resolve("exceljs/dist/exceljs.min.js"));
      if (!importer || !id.startsWith(".")) return;
      const target = path.resolve(path.dirname(importer),id);
      for (const [source,adapter] of Object.entries({db:"store.mjs",auth:"auth-lib.mjs",mail:"mail.ts","product-photo":"photo.ts"}))
        if (target === path.resolve("server",source)) return normalizePath(path.resolve("sites/native",adapter));
    },
    load(id) { if (id === "\0vesta-assets") return "export default " + JSON.stringify(assets); },
  }],
  build: {
    outDir: "dist/server",
    emptyOutDir: true,
    target: "es2022",
    minify: "esbuild",
    rollupOptions: { external: id => id.startsWith("node:") || id === "cloudflare:workers", output:{inlineDynamicImports:true} },
    lib: { entry: "sites/entry.mjs", formats: ["es"], fileName: () => "index.js" },
  },
});
await mkdir("dist/.openai", { recursive: true });
await copyFile(".openai/hosting.json", "dist/.openai/hosting.json");
