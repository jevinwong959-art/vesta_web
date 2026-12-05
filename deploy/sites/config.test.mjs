import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { checkedOrigin, nginxConfig } from "./provision.mjs";

const baseline = readFileSync(
  new URL("../nginx.conf", import.meta.url),
  "utf8",
);
const directive = "    include /etc/vesta-sites-760/nginx-location.conf;";
test("独立网关只在 HTTPS 虚拟主机增加一条 include，重复应用保持一致", () => {
  const updated = nginxConfig(baseline);
  assert.equal(updated.replace(directive + "\n", ""), baseline);
  assert.ok(updated.indexOf(directive) > updated.indexOf("listen 443 ssl;"));
  assert.equal(nginxConfig(updated), updated);
});
test("未知的正式站布局和重复 TLS 块由操作者核对", () => {
  assert.throws(() =>
    nginxConfig(baseline.replace("127.0.0.1:3100", "127.0.0.1:3000")),
  );
  assert.throws(() => nginxConfig(baseline + "\n" + baseline));
});
test("只接受完整独立 HTTPS origin", () => {
  assert.equal(
    checkedOrigin("https://portal.example.org").hostname,
    "portal.example.org",
  );
  for (const value of [
    "http://portal.example.org",
    "https://portal.example.org/",
    "https://portal.example.org/?a=b",
    "https://u@portal.example.org",
    "https://www.vestaww.shop",
  ]) {
    assert.throws(() => checkedOrigin(value));
  }
});
