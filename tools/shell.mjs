// 圏外でも開けるように端末に置いておくファイルの一覧と版番号を作り直す：node tools/shell.mjs
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname, SW = "firebase-messaging-sw.js";
const walk = (d) => readdirSync(join(ROOT, d)).sort().flatMap((f) => { const p = `${d}/${f}`; return statSync(join(ROOT, p)).isDirectory() ? walk(p) : [p]; });
/** 画面を出すのに要るファイル。食品と料理の絵は、使ったときに置く */
export const shellFiles = () => ["index.html", "shelf_life.json", "manifest.webmanifest", ...walk("css"), ...walk("js").filter((f) => f.endsWith(".js")), ...walk("icons"), ...walk("img/p")];
const swBody = () => readFileSync(join(ROOT, SW), "utf8").replace(/^const SHELL = .*$/m, "").replace(/^const PICS = .*$/m, "").replace(/^const VERSION = .*$/m, "");
const hash = (files) => { const h = createHash("sha256"); files.forEach((f) => h.update(f).update(readFileSync(join(ROOT, f)))); return h; };
export const picsVersion = () => hash([...walk("img/f"), ...walk("img/d")]).digest("hex").slice(0, 8);
export const version = () => hash([...shellFiles(), ...walk("img/f"), ...walk("img/d")]).update(swBody()).digest("hex").slice(0, 12);
/** Android アプリが端末に写しを作るための、全ファイルの中身の印（WebFiles.mark と同じ決め方） */
export const marks = () => Object.fromEntries([...shellFiles(), ...walk("img/f"), ...walk("img/d")].map((f) => [f, createHash("sha256").update(readFileSync(join(ROOT, f))).digest("hex").slice(0, 16)]));
export const read = () => { const s = readFileSync(join(ROOT, SW), "utf8"); return { version: /^const VERSION = "(.*)";$/m.exec(s)?.[1], pics: /^const PICS = "pics-(.*)";$/m.exec(s)?.[1], shell: JSON.parse(/^const SHELL = (.*);$/m.exec(s)[1]), json: JSON.parse(readFileSync(join(ROOT, "version.json"), "utf8")).version, at: JSON.parse(readFileSync(join(ROOT, "version.json"), "utf8")).at }; };
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const v = version(), s = readFileSync(join(ROOT, SW), "utf8").replace(/^const VERSION = .*$/m, `const VERSION = "${v}";`).replace(/^const PICS = .*$/m, `const PICS = "pics-${picsVersion()}";`).replace(/^const SHELL = .*$/m, `const SHELL = ${JSON.stringify(shellFiles())};`);
  const old = read(); writeFileSync(join(ROOT, SW), s); // Android アプリは at を見て、同梱の版と公開中の版の新しいほうを使う
  writeFileSync(join(ROOT, "version.json"), `${JSON.stringify({ version: v, at: old.json === v && old.at ? old.at : Math.floor(Date.now() / 1000), files: marks() }, null, 0)}\n`); console.log(v);
}
