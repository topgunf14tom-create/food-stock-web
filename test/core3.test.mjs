import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as C from "../js/core.js";
import * as D from "../js/core3.js";

C.initShelf(JSON.parse(readFileSync(new URL("../shelf_life.json", import.meta.url))));
const T = "2026-12-25"; // 金曜
const item = (name, expiry, x = {}) => ({ id: name, name, expiry, storage: "fridge", status: "active", remaining: 1, ...x });

test("印字の期限：よくある書き方を読む", () => {
  const f = (s) => D.parsePrintedDate(s, T);
  assert.equal(f("賞味期限 26.12.28"), "2026-12-28");
  assert.equal(f("2026.12.28"), "2026-12-28");
  assert.equal(f("2027/1/5"), "2027-01-05");
  assert.equal(f("261228"), "2026-12-28");
  assert.equal(f("20270105 A2"), "2027-01-05");
  assert.equal(f("2026年12月28日"), "2026-12-28");
  assert.equal(f("26年12月28日"), "2026-12-28");
  assert.equal(f("26 12 28"), "2026-12-28");
  assert.equal(f("２６．１２．２８"), "2026-12-28");
});
test("印字の期限：年の無い日付は近いほうの年にする", () => {
  assert.equal(D.parsePrintedDate("12.28", T), "2026-12-28");
  assert.equal(D.parsePrintedDate("1/5", T), "2027-01-05");
  assert.equal(D.parsePrintedDate("12月20日", T), "2026-12-20"); // 5日前に切れた物は去年にしない
});
test("印字の期限：年月だけの物は月末", () => {
  assert.equal(D.parsePrintedDate("2027.03", T), "2027-03-31");
  assert.equal(D.parsePrintedDate("2028年2月", T), "2028-02-29");
  assert.equal(D.parsePrintedDate("27.6", T), "2027-06-30");
});
test("印字の期限：日付でない物・あり得ない日は読まない", () => {
  for (const s of ["", null, "牛乳 1000ml", "26.13.40", "2026.02.30", "100g 78円", "99.99.99"]) assert.equal(D.parsePrintedDate(s, T), null, String(s));
});

test("期限：印字があれば印字、開封したら早いほう", () => {
  const e = (x) => D.expiryOf({ name: "牛乳", baseDate: T, storage: "fridge", ...x }).expiry;
  assert.equal(e({ printed: "2027-01-04" }), "2027-01-04");
  const opened = e({ opened: true });
  assert.equal(e({ printed: "2027-01-04", opened: true }), opened < "2027-01-04" ? opened : "2027-01-04");
  assert.equal(e({ printed: "2026-12-26", opened: true }), "2026-12-26");
});
test("期限：冷凍したら印字より目安を使う", () => {
  const x = D.expiryOf({ name: "鶏むね肉", baseDate: T, storage: "freezer", printed: "2026-12-26" });
  assert.equal(x.expiry, C.computeExpiry({ name: "鶏むね肉", baseDate: T, storage: "freezer", opened: false }).expiry);
});
test("目安の学習：2回たまるまでは使わず、たまったら平均", () => {
  const key = D.learnKey("明治 おいしい牛乳", "fridge", false);
  assert.equal(key, D.learnKey("牛乳", "fridge", false)); // 同じ食品なら同じキー
  assert.notEqual(key, D.learnKey("牛乳", "fridge", true));
  let l = {};
  l = { ...l, [key]: D.learnAdd(l, key, 10) };
  assert.equal(D.expiryOf({ name: "牛乳", baseDate: T, storage: "fridge", learn: l }).learned, false);
  l = { ...l, [key]: D.learnAdd(l, key, 12) };
  assert.deepEqual(D.expiryOf({ name: "牛乳", baseDate: T, storage: "fridge", learn: l }), { expiry: C.addDays(T, 11), matched: true, learned: true });
});
test("目安の学習：0日以下や極端な値は覚えない", () => {
  assert.equal(D.learnAdd({}, "x", 0), null);
  assert.equal(D.learnAdd({}, "x", 4000), null);
});

test("残り日数の言い方", () => {
  const f = (e) => D.leftLabel(e, T);
  assert.equal(f("2026-12-25"), "きょうまで");
  assert.equal(f("2026-12-26"), "あと1日");
  assert.equal(f("2026-12-24"), "1日すぎた");
  assert.equal(f("2027-02-07"), "あと44日");
  assert.equal(f("2027-03-20"), "3月まで");
  assert.equal(f("2028-03-20"), "2028年3月");
});

test("棚分け：きょう・あしたは全部の場所から。備蓄は別", () => {
  const s = D.shelves([
    item("味噌", "2027-03-01"), item("鶏", "2026-12-25"), item("パン", "2026-12-26", { storage: "pantry" }),
    item("鮭", "2026-12-27"), item("卵", "2027-01-01"), item("豆腐", "2027-01-02"), item("氷", "2026-12-26", { storage: "freezer" }),
    item("水", "2026-12-25", { storage: "pantry", reserve: true }), item("済", "2026-12-25", { status: "used" }), item("バナナ", "2026-12-29", { storage: "pantry" }),
  ], T);
  assert.deepEqual(s.urgent.map((i) => i.name), ["鶏", "パン", "氷"]);
  assert.deepEqual(s.week.map((i) => i.name), ["鮭", "卵"]);
  assert.deepEqual(s.later.map((i) => i.name), ["豆腐", "味噌"]);
  assert.deepEqual(s.pantry.map((i) => i.name), ["パン", "バナナ"]);
  assert.deepEqual(s.freezer.map((i) => i.name), ["氷"]);
  assert.deepEqual(s.reserve.map((i) => i.name), ["水"]);
});

test("棚分け：きょうまでの物を先頭に、過ぎた物はその次", () => {
  const s = D.shelves([item("もやし", "2026-12-23"), item("牛乳", "2026-12-26"), item("豆腐", "2026-12-24"), item("鶏", "2026-12-25")], T);
  assert.deepEqual(s.urgent.map((i) => i.name), ["鶏", "豆腐", "もやし", "牛乳"]);
});

test("備蓄：種類と1個あたりの量を名前から決める", () => {
  assert.deepEqual(D.reserveGuess("天然水 2L"), { kind: "water", per: 2 });
  assert.deepEqual(D.reserveGuess("水 500ml"), { kind: "water", per: 0.5 });
  assert.deepEqual(D.reserveGuess("ミネラルウォーター"), { kind: "water", per: 2 });
  assert.deepEqual(D.reserveGuess("アルファ米"), { kind: "food", per: 1 });
  assert.deepEqual(D.reserveGuess("さば缶"), { kind: "food", per: 1 });
  assert.deepEqual(D.reserveGuess("カセットボンベ"), { kind: "other", per: 0 });
  assert.deepEqual(D.reserveGuess("水ようかん"), { kind: "food", per: 1 });
});
test("備蓄：必要量は人数×日数（水3L・食事3食）", () => {
  const list = [item("水 2L", "2028-01-01", { reserve: true, reserveKind: "water", per: 2, qty: 3 }), item("缶", "2028-01-01", { reserve: true, reserveKind: "food", per: 1, qty: 8 }), item("ボンベ", "2030-01-01", { reserve: true, reserveKind: "other", per: 0, qty: 2 })];
  assert.deepEqual(D.reserveTotals(list, { people: 2, days: 3 }), { water: { have: 6, need: 18 }, food: { have: 8, need: 18 }, other: 2 });
});
test("備蓄：お知らせは30・14・7日前と2日前から", () => {
  const n = (d) => D.reserveNotice(C.addDays(T, d), T);
  assert.deepEqual([31, 30, 29, 14, 8, 7, 3, 2, 0, -1].map(n), [false, true, false, true, false, true, false, true, true, false]);
});

test("日用品：品名で見分ける", () => {
  for (const s of ["トイレットペーパー", "食器用洗剤", "シャンプー 詰替", "ティッシュ", "ラップ", "歯ブラシ", "ゴミ袋"]) assert.equal(D.isDaily(s), true, s);
  for (const s of ["牛乳", "卵", "ラップサンド", "洗い物"]) assert.equal(D.isDaily(s), false, s);
});
test("日用品：レシートの行を一般名にする", () => {
  assert.equal(D.dailyName("ｴﾘｴｰﾙ ﾄｲﾚｯﾄ 12R"), "トイレットペーパー");
  assert.equal(D.dailyName("クリネックス ティシュー 5P"), "ティッシュ");
  assert.equal(D.dailyName("キュキュット 詰替"), "食器用洗剤");
  assert.equal(D.dailyName("アタック ZERO"), "洗濯洗剤");
  assert.equal(D.dailyName("乾電池 単3"), "乾電池");
  assert.equal(D.dailyName("レジ袋"), null);
  assert.equal(D.dailyName("謎の商品"), null);
});
const day = (ymd) => Date.parse(`${ymd}T12:00:00+09:00`);
const rc = (ymd, ...names) => ({ date: day(ymd), items: names.map((name) => ({ name, price: 300, category: "DAILY" })) });
test("日用品：買った間隔から切れそうな物を出す", () => {
  const r = [rc("2026-09-28", "トイレットペーパー"), rc("2026-10-28", "エリエール トイレット"), rc("2026-11-27", "トイレットペーパー 12R"), rc("2026-12-20", "ティッシュ")];
  assert.deepEqual(D.dailyForecast(r, { shopping: [], snooze: {}, today: T }), [{ name: "トイレットペーパー", last: "2026-11-27", next: "2026-12-27", every: 30 }]);
});
test("日用品：もうメモにある物・消したばかりの物・先の物は出さない", () => {
  const r = [rc("2026-10-28", "トイレットペーパー"), rc("2026-11-27", "トイレットペーパー")];
  assert.equal(D.dailyForecast(r, { shopping: [{ name: "トイレットペーパー", checked: false }], snooze: {}, today: T }).length, 0);
  assert.equal(D.dailyForecast(r, { shopping: [], snooze: { [C.normalizeName("トイレットペーパー")]: "2026-12-30" }, today: T }).length, 0);
  assert.equal(D.dailyForecast(r, { shopping: [], snooze: {}, today: "2026-12-10" }).length, 0);
});
test("日用品：ずっと買っていない物は出さない（間隔の3倍を過ぎたら対象外）", () => {
  const r = [rc("2026-06-01", "歯ブラシ"), rc("2026-07-01", "歯ブラシ")];
  assert.equal(D.dailyForecast(r, { shopping: [], snooze: {}, today: T }).length, 0);
});
test("消した物は7日間入れない", () => {
  const s = { [C.normalizeName("卵")]: "2027-01-01" };
  assert.equal(D.isSnoozed(s, "卵", T), true);
  assert.equal(D.isSnoozed(s, "たまご", T), true); // 表記ゆれ
  assert.equal(D.isSnoozed(s, "卵", "2027-01-01"), false);
});

test("足りない材料：うちの調味料は除く。登録が無ければ基本の調味料だけ除く", () => {
  const r = { ingredients: [{ name: "豚肉" }, { name: "オイスターソース" }, { name: "醤油" }, { name: "みりん" }, { name: "水" }] };
  assert.deepEqual(D.missingFor(r, [item("豚こま", "2026-12-26")], []), ["オイスターソース", "みりん"]);
  assert.deepEqual(D.missingFor(r, [item("豚こま", "2026-12-26")], ["オイスターソース", "しょうゆ", "みりん"]), []);
  assert.deepEqual(D.missingFor(r, [item("豚こま", "2026-12-26")], ["みりん"]), ["オイスターソース", "醤油"]); // 登録したら登録どおり
});

test("材料に当たる在庫：豚肉には豚こま、期限の近い順。備蓄は使わない", () => {
  const st = [item("豚バラ", "2026-12-28"), item("豚こま", "2026-12-26"), item("さば缶", "2026-12-25", { reserve: true })];
  assert.equal(D.stockFor("豚肉", st).name, "豚こま");
  assert.equal(D.stockFor("豚バラ肉", st).name, "豚バラ");
  assert.equal(D.stockFor("さば", st), null);
  assert.equal(D.stockFor("鶏肉", st), null);
});

test("タイマー：手順の時間を拾う", () => {
  assert.deepEqual(D.stepTimers("中火で5分焼き、裏返して3分焼く"), [{ label: "5分", sec: 300 }, { label: "3分", sec: 180 }]);
  assert.deepEqual(D.stepTimers("2〜3分ゆでる"), [{ label: "2〜3分", sec: 120 }]);
  assert.deepEqual(D.stepTimers("600Wで2分30秒温める"), [{ label: "2分30秒", sec: 150 }]);
  assert.deepEqual(D.stepTimers("弱火で1時間30分煮込む"), [{ label: "1時間30分", sec: 5400 }]);
  assert.deepEqual(D.stepTimers("30秒炒める"), [{ label: "30秒", sec: 30 }]);
  assert.deepEqual(D.stepTimers("１０分おく"), [{ label: "10分", sec: 600 }]);
});
test("タイマー：時間でない分は拾わない", () => {
  for (const s of ["3等分に切る", "半分に切る", "2分の1個を使う", "2人分に分ける", "塩分をふき取る", "180度に予熱する", "5分の1量"]) assert.deepEqual(D.stepTimers(s), [], s);
});

test("夕飯の人数：答えが無い人はいる、遅い人も数える", () => {
  assert.deepEqual(D.dinnerCount(["a", "b"], undefined), { eat: 2, late: 0, skip: 0, servings: 2 });
  assert.deepEqual(D.dinnerCount(["a", "b"], { a: "skip" }), { eat: 1, late: 0, skip: 1, servings: 1 });
  assert.deepEqual(D.dinnerCount(["a", "b"], { a: "late", b: "eat" }), { eat: 1, late: 1, skip: 0, servings: 2 });
  assert.deepEqual(D.dinnerCount(["a", "b"], { a: "skip", b: "skip" }), { eat: 0, late: 0, skip: 2, servings: 0 });
});
test("冷凍のすすめ：期限までに家で夕飯を食べる日が無い物だけ", () => {
  const items = [item("鶏むね肉", "2026-12-27"), item("牛乳", "2026-12-27"), item("鮭", "2026-12-29"), item("レタス", "2026-12-27"), item("豚肉", "2026-12-24")];
  const no = { ans: { a: "skip", b: "skip" } };
  const dinners = { "2026-12-25": no, "2026-12-26": no, "2026-12-27": no };
  const r = D.freezeAdvice(items, dinners, ["a", "b"], T);
  assert.deepEqual(r.map((x) => x.item.name), ["鶏むね肉"]); // 牛乳・レタスは冷凍向きでない、鮭は29日まで食べる日がある、豚肉は期限切れ
  assert.equal(r[0].until, C.computeExpiry({ name: "鶏むね肉", baseDate: T, storage: "freezer", opened: false }).expiry);
  assert.deepEqual(D.freezeAdvice(items, {}, ["a", "b"], T), []);
});

test("買い物を終える：食品は在庫へ、日用品は消すだけ、チェックなしは残す", () => {
  const sh = [{ id: "1", name: "牛乳", checked: true }, { id: "2", name: "トイレットペーパー", checked: true, kind: "daily" }, { id: "3", name: "卵", checked: false }, { id: "4", name: "洗剤", checked: true }];
  const r = D.finishShopping(sh, []);
  assert.deepEqual(r.toStock.map((s) => s.id), ["1"]);
  assert.deepEqual(r.daily.map((s) => s.id), ["2", "4"]);
  assert.deepEqual(r.remove, ["1", "2", "4"]);
});
test("買い物を終える：前の版のアプリがもう入れた物は二重に入れない", () => {
  const now = Date.now(), sh = [{ id: "1", name: "牛乳", checked: true, doneAt: now }];
  const r = D.finishShopping(sh, [item("牛乳", "2027-01-01", { source: "shopping", addedAt: now + 500 })]);
  assert.deepEqual(r.toStock, []);
  assert.deepEqual(r.remove, ["1"]);
});

test("月の記録：使い切った物と捨てた物、捨てた金額と先月との差", () => {
  const at = (ymd) => Date.parse(`${ymd}T20:00:00+09:00`);
  const h = [item("鶏", "", { status: "used", closedAt: at("2026-12-01") }), item("卵", "", { status: "used", closedAt: at("2026-12-03") }), item("もやし", "", { status: "discarded", closedAt: at("2026-12-02"), price: 38 }), item("パン", "", { status: "discarded", closedAt: at("2026-11-02"), price: 200 }), item("豆腐", "", { status: "moved", closedAt: at("2026-12-02") }), item("牛乳", "")];
  assert.deepEqual(D.monthLog(h, "2026-12"), { total: 3, eaten: 2, lost: 1, yen: 38, prevYen: 200, foods: [{ name: "卵", lost: false }, { name: "鶏", lost: false }, { name: "もやし", lost: true }] });
  assert.deepEqual(D.monthLog(h, "2026-10"), { total: 0, eaten: 0, lost: 0, yen: 0, prevYen: 0, foods: [] });
});

test("献立の指示：調味料・道具・日ごとの人数を入れる", () => {
  const base = { items: [item("鮭", "2026-12-26")], today: T, pantry: ["醤油", "みりん"], tools: ["フライパン"], servings: 2 };
  const p = D.recipePrompt({ ...base, mode: "week", days: 3, perDay: [{ date: "2026-12-25", servings: 2 }, { date: "2026-12-26", servings: 0 }, { date: "2026-12-27", servings: 1 }] });
  assert.match(p, /家にある調味料：醤油、みりん/);
  assert.match(p, /使える道具：フライパン/);
  assert.match(p, /12\/25は2人分、12\/27は1人分/);
  assert.match(p, /合計2件/);
  assert.match(p, /"kind"/);
  assert.doesNotMatch(D.recipePrompt({ ...base, mode: "useup", tools: [] }), /使える道具/);
});
test("AIの答え：壊れたJSON・余計な文・型違いに耐える", () => {
  assert.deepEqual(D.parseRecipeList("こわれた{"), []);
  const r = D.parseRecipeList('```json\n{"recipes":[{"title":" 鮭のホイル焼き ","minutes":"20分","servings":"2","ingredients":["鮭",{"name":"しめじ","amount":"1/2袋"},{"amount":"x"}],"steps":"包む\\n焼く","kind":"foil"},{"minutes":3}]}\n```');
  assert.deepEqual(r, [{ title: "鮭のホイル焼き", minutes: 20, servings: 2, ingredients: [{ name: "鮭", amount: "" }, { name: "しめじ", amount: "1/2袋" }], steps: ["包む", "焼く"], kind: "foil" }]);
});
test("AIの答え：手順の先頭の番号は外す", () => {
  const [r] = D.parseRecipeList('{"recipes":[{"title":"x","steps":["1. 切る","② 焼く","3）盛る","2分ゆでる"]}]}');
  assert.deepEqual(r.steps, ["切る", "焼く", "盛る", "2分ゆでる"]);
});
test("期限の写真の答え：印字の文字を優先して読み、読めない物は目安のまま", () => {
  const r = D.parseDated('{"items":[{"name":"牛乳","text":"26.12.28","date":"2025-12-28"},{"name":"豆腐","text":"","date":"2026-12-30"},{"name":"ハム","text":"??","date":null},{"name":""}]}', T);
  assert.deepEqual(r, [{ name: "牛乳", date: "2026-12-28", storage: "fridge" }, { name: "豆腐", date: "2026-12-30", storage: "fridge" }, { name: "ハム", date: null, storage: "fridge" }]);
});

test("冷蔵庫の写真：表記ゆれ・総称は在庫の物とみなす", () => {
  const st = [item("たまご", "2027-01-05"), item("豚こま切れ", "2026-12-27"), item("ﾄｳﾌ ｷﾇｺﾞｼ", "2026-12-28"), item("納豆", "2027-01-01"), item("アイス", "2027-03-01", { storage: "freezer" })];
  const r = D.photoMatch(["卵", "豚肉", "豆腐", "レタス", "卵"], st, "fridge");
  assert.deepEqual(r.toAdd, ["レタス", "卵"]);
  assert.deepEqual(r.missing.map((i) => i.name), ["納豆"]);
  assert.deepEqual(r.matched.map((i) => i.name), ["たまご", "豚こま切れ", "ﾄｳﾌ ｷﾇｺﾞｼ"]);
});
test("使った量の見当：分量の書き方から", () => {
  const f = D.useGuess;
  assert.equal(f("ほうれん草", "1/2束"), 0.5); assert.equal(f("鶏むね肉", "1枚"), 1); assert.equal(f("牛乳", "200ml"), 0.25); assert.equal(f("牛乳", "500ml"), 0.5);
  assert.equal(f("卵", "2個"), 0.25); assert.equal(f("たまご", "5個"), 0.5); assert.equal(f("にんじん", "半分"), 0.5); assert.equal(f("キャベツ", "1/4個"), 0.25);
  assert.equal(f("マヨネーズ", "大さじ2"), 0.25); assert.equal(f("しょうが", "1かけ"), 0.25); assert.equal(f("豚こま", "200g"), 1); assert.equal(f("鮭", undefined), 1); assert.equal(f("豆腐", "１／２丁"), 0.5);
});
