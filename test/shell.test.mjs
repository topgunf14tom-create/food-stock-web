import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { picsVersion, read, shellFiles, version } from "../tools/shell.mjs";

const ROOT = new URL("..", import.meta.url).pathname;

test("端末に置くファイルの一覧と版番号が最新（変えたら node tools/shell.mjs）", () => {
  const r = read();
  assert.deepEqual(r.shell, shellFiles());
  assert.equal(r.version, version());
  assert.equal(r.pics, picsVersion());
  assert.equal(r.json, r.version);
});
test("画面を動かす部品は全部このフォルダにある（圏外でも、初めて開いた次から動く）", () => {
  const js = shellFiles().filter((f) => f.endsWith(".js")), away = [], lost = [];
  for (const f of js) for (const [, a, b] of readFileSync(join(ROOT, f), "utf8").matchAll(/(?:^|[;}\n])\s*(?:import|export)\b[^"';]*?\bfrom\s*["']([^"']+)["']|(?:^|[;}\n])\s*import\s*["']([^"']+)["']/g)) {
    const to = a || b; if (!to.startsWith(".")) away.push(`${f} → ${to}`); else if (!js.includes(join(dirname(f), to))) lost.push(`${f} → ${to}`);
  }
  assert.deepEqual(away, []); assert.deepEqual(lost, []); assert.ok(js.some((f) => f.includes("vendor/firebase/")));
});
test("version.json に、Android が写しを作るためのファイルの印が全部ある", () => {
  const v = JSON.parse(readFileSync(join(ROOT, "version.json"), "utf8"));
  assert.ok(v.files["index.html"] && v.files["img/f/milk.webp"] && v.files["js/vendor/firebase/firebase-app.js"]);
  assert.deepEqual(Object.keys(v.files).filter((f) => !shellFiles().includes(f) && !f.startsWith("img/")), []);
  for (const f of shellFiles()) assert.equal(v.files[f], createHash("sha256").update(readFileSync(join(ROOT, f))).digest("hex").slice(0, 16), f);
});
