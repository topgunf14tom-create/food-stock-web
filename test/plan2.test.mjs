import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as C from "../js/core.js";

C.initShelf(JSON.parse(readFileSync(new URL("../shelf_life.json", import.meta.url))));
const D = (s) => Date.parse(s + "T03:00:00Z"); // JST 12:00
const it = (o) => ({ id: o.id || o.name, name: o.name, storage: o.storage || "fridge", status: o.status || "active", qty: 1, remaining: o.remaining ?? 1, price: o.price ?? null, addedAt: o.addedAt ?? 0, closedAt: o.closedAt ?? null, pendingReceipt: o.pendingReceipt ?? false, expiry: o.expiry || "2026-12-25" });

test("consume：残量を減らし、0で使い切り", () => {
  assert.deepEqual(C.consume(it({ name: "牛乳" }), 0.5), { remaining: 0.5, status: "active" });
  assert.deepEqual(C.consume(it({ name: "牛乳", remaining: 0.25 }), 0.5), { remaining: 0, status: "used" });
});

test("stockNote：個数と残り少し", () => {
  assert.equal(C.stockNote("卵", [it({ id: "a", name: "卵" }), it({ id: "b", name: "たまご" })]), "冷蔵庫に残り2個");
  assert.equal(C.stockNote("牛乳", [it({ name: "牛乳", remaining: 0.25 })]), "冷蔵庫に残り少し");
  assert.equal(C.stockNote("納豆", [it({ name: "牛乳" }), it({ name: "納豆", status: "used" })]), null);
});

test("stapleMissing：在庫にも買い物メモにも無い常備品", () => {
  const r = C.stapleMissing(["卵", "牛乳", "納豆"], [it({ name: "卵" })], [{ name: "牛乳", checked: false }, { name: "納豆", checked: true }]);
  assert.deepEqual(r, ["納豆"]);
});

test("forecast：2回以上の購入で平均間隔から次回を予測", () => {
  const history = [
    it({ id: "1", name: "牛乳", status: "used", addedAt: D("2026-12-01") }),
    it({ id: "2", name: "牛乳", status: "used", addedAt: D("2026-12-08") }),
    it({ id: "3", name: "牛乳", status: "used", addedAt: D("2026-12-15") }),
    it({ id: "4", name: "豆腐", status: "used", addedAt: D("2026-12-10") }),
  ];
  assert.deepEqual(C.forecast(history, [], [], "2026-12-20"), [{ name: "牛乳", next: "2026-12-22" }]);
  assert.deepEqual(C.forecast(history, [], [], "2026-12-18"), []);
  assert.deepEqual(C.forecast(history, [it({ id: "5", name: "牛乳" })], [], "2026-12-20"), []);
  assert.deepEqual(C.forecast(history, [], [{ name: "牛乳", checked: false }], "2026-12-20"), []);
});

test("matchReceipt：買い物中モードの在庫と突き合わせ、1在庫1行", () => {
  const pending = [it({ id: "p1", name: "牛乳", pendingReceipt: true })];
  const lines = [{ name: "明治おいしい牛乳", price: 268, category: "FOOD" }, { name: "牛乳", price: 198, category: "FOOD" }, { name: "卵", price: 258, category: "FOOD" }];
  const r = C.matchReceipt(lines, pending);
  assert.deepEqual(r.matched.map((m) => [m.line.price, m.item.id]), [[268, "p1"]]);
  assert.deepEqual(r.rest.map((l) => l.price), [198, 258]);
});

test("freezerFill", () => {
  const items = [it({ name: "a", storage: "freezer" }), it({ name: "b", storage: "freezer" }), it({ name: "c" }), it({ name: "d", storage: "freezer", status: "used" })];
  assert.deepEqual(C.freezerFill(items, 4), { count: 2, ratio: 0.5 });
  assert.deepEqual(C.freezerFill(items, 0), { count: 2, ratio: 1 });
});

test("expiryGuide：消費期限と賞味期限で文言が変わる", () => {
  assert.match(C.expiryGuide("鶏むね肉", "2026-12-19", "2026-12-20"), /消費期限/);
  assert.match(C.expiryGuide("ヨーグルト", "2026-12-18", "2026-12-20"), /賞味期限/);
  assert.equal(C.expiryGuide("ヨーグルト", "2026-12-22", "2026-12-20"), null);
});

test("lossReport：今月と先月", () => {
  const items = [
    it({ name: "a", status: "used", closedAt: D("2026-12-03") }),
    it({ name: "b", status: "used", closedAt: D("2026-12-05") }),
    it({ name: "c", status: "discarded", price: 300, closedAt: D("2026-12-06") }),
    it({ name: "d", status: "discarded", price: 200, closedAt: D("2026-11-20") }),
    it({ name: "e", status: "moved", closedAt: D("2026-12-07") }),
  ];
  assert.deepEqual(C.lossReport(items, "2026-12"), { used: 2, discarded: 1, usedRate: 2 / 3, discardedYen: 300, prev: { used: 0, discarded: 1, usedRate: 0, discardedYen: 200 } });
});

test("budgetLeft：予算の解決と1日あたり", () => {
  const budgets = [{ month: "2026-10", categories: { FOOD: 40000 } }, { month: "2026-12", categories: { FOOD: 50000 } }, { month: "2027-01", categories: { FOOD: 1 } }];
  const receipts = [
    { date: D("2026-12-05"), items: [{ price: 10000, category: "FOOD" }, { price: 500, category: "DAILY" }] },
    { date: D("2026-11-30"), items: [{ price: 9999, category: "FOOD" }] },
  ];
  assert.deepEqual(C.budgetLeft(budgets, receipts, "2026-12-20"), { budget: 50000, spent: 10000, left: 40000, perDay: 3333 });
  assert.equal(C.budgetLeft([], receipts, "2026-12-20"), null);
});

test("weatherTag", () => {
  assert.equal(C.weatherTag(8, 0), "cold");
  assert.equal(C.weatherTag(30, 0), "hot");
  assert.equal(C.weatherTag(18, 6), "rain");
  assert.equal(C.weatherTag(18, 0), null);
  assert.equal(C.weatherTag(null, null), null);
});

test("servingsFromCalendar", () => {
  assert.equal(C.servingsFromCalendar([], 2), 2);
  assert.equal(C.servingsFromCalendar([{ title: "大阪出張" }], 2), 1);
  assert.equal(C.servingsFromCalendar([{ title: "来客（両親）" }], 2), 4);
  assert.equal(C.servingsFromCalendar([{ title: "出張" }, { title: "出張" }], 1), 1);
});

test("missingIngredients：基本調味料は除外", () => {
  const recipe = { ingredients: [{ name: "鶏もも肉" }, { name: "玉ねぎ" }, { name: "塩" }, { name: "サラダ油" }, { name: "卵" }] };
  assert.deepEqual(C.missingIngredients(recipe, [it({ name: "国産若鶏もも" }), it({ name: "たまご" })]), ["玉ねぎ"]);
});

test("buildRecipePrompt：期限の近い物が優先、苦手は除外", () => {
  const p = C.buildRecipePrompt({
    items: [it({ name: "米", expiry: "2027-03-01" }), it({ name: "豆腐", expiry: "2026-12-21" })],
    today: "2026-12-20", dislikes: ["パクチー"], conditions: ["15分以内"], servings: 2, weather: "cold", perDay: 1500, liked: ["麻婆豆腐"], mode: "useup",
  });
  assert.ok(p.indexOf("豆腐") < p.indexOf("米"));
  assert.match(p, /優先.*豆腐/);
  assert.match(p, /パクチー/);
  assert.match(p, /15分以内/);
  assert.match(p, /2人分/);
  assert.match(p, /寒い/);
  assert.match(p, /1500円/);
  assert.match(p, /麻婆豆腐/);
  assert.match(p, /"recipes"/);
});

test("parseRecipes", () => {
  const t = 'はい\n{"recipes":[{"title":"麻婆豆腐","minutes":15,"servings":2,"ingredients":[{"name":"豆腐","amount":"1丁"}],"steps":["切る"]}]}';
  assert.equal(C.parseRecipes(t)[0].title, "麻婆豆腐");
  assert.deepEqual(C.parseRecipes("壊れた"), []);
});
