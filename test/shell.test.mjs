import { test } from "node:test";
import assert from "node:assert/strict";
import { picsVersion, read, shellFiles, version } from "../tools/shell.mjs";

test("端末に置くファイルの一覧と版番号が最新（変えたら node tools/shell.mjs）", () => {
  const r = read();
  assert.deepEqual(r.shell, shellFiles());
  assert.equal(r.version, version());
  assert.equal(r.pics, picsVersion());
  assert.equal(r.json, r.version);
});
