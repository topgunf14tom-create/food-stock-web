// 見本のデータ（2人の冷蔵庫）。日付は「今日」からの日数で作る
const DAY = 864e5, now = Date.now(), ymd = (n) => new Date(now + 9 * 36e5 + n * DAY).toISOString().slice(0, 10), db = (window.__db = new Map());
const set = (p, d) => db.set(p, d);
window.__user = window.__nologin ? null : { uid: "u1", email: "masayuki@example.com", displayName: "まさゆき" };
set("users/u1", { name: "まさゆき", householdId: "h1", activeFridgeId: "f1", notifyHour: 18 });
if (!window.__nofridge) {
  set("fridges/f1", { name: "まさゆきの家", inviteCode: "K7M2QX", members: ["u1", "u2"], memberNames: { u1: "まさゆき", u2: "瑞希" }, joinedAt: { u1: now - 60 * DAY, u2: now - 50 * DAY }, createdBy: "u1", createdAt: now - 60 * DAY, archived: false, staples: ["卵", "牛乳", "食パン"], freezerCapacity: 30, pantry: ["塩", "こしょう", "醤油", "みりん", "酒", "サラダ油", "バター", "小麦粉", "コンソメ"], tools: ["フライパン", "鍋", "電子レンジ"], prefs: { u2: { dislikes: ["セロリ"] } } });
  set("fridges/f2", { name: "瑞希の家", inviteCode: "P4RT8Z", members: ["u1", "u2"], memberNames: { u1: "まさゆき", u2: "瑞希" }, joinedAt: { u1: now }, createdBy: "u2", createdAt: now, archived: false, staples: [], freezerCapacity: 20 });
  let n = 0; const item = (name, d, o = {}) => set(`fridges/f1/items/i${String(++n).padStart(3, "0")}`, { name, storage: "fridge", qty: 1, unit: "", expiry: ymd(d), baseDate: ymd(-3), opened: false, manual: false, matched: true, source: "manual", receiptId: null, price: null, status: "active", addedBy: "u1", addedAt: now - 3 * DAY, closedAt: null, remaining: 1, pendingReceipt: false, ...o });
  if (!window.__empty) {
    [["鶏むね肉", 0], ["もやし", -1], ["牛乳", 1, { opened: true, openedAt: ymd(-6), remaining: 0.5 }], ["ほうれん草", 2], ["鮭", 2], ["カレー", 3], ["ヨーグルト", 4], ["ウインナー", 5], ["きゅうり", 5], ["納豆", 7], ["たまご", 11], ["にんじん", 12], ["キムチ", 13], ["スライスチーズ", 23], ["味噌", 80], ["豚こま切れ", 2], ["ﾄｳﾌ ｷﾇｺﾞｼ 300G", 3], ["瑞希のひみつの煮びたし", 4], ["めんつゆ", 160], ["トマト", 6]].forEach((a) => item(...a));
    [["冷凍うどん", 60], ["豚バラ", 22], ["アイス", 70], ["食パン", 26], ["餃子", 28], ["ひき肉", 14]].forEach(([a, d]) => item(a, d, { storage: "freezer" }));
    [["バナナ", 1], ["玉ねぎ", 40], ["じゃがいも", 38], ["スパゲッティ", 300], ["砂糖", 320]].forEach(([a, d]) => item(a, d, { storage: "pantry" }));
    [["天然水 2L", 420, "water", 2, 4], ["さば缶", 700, "food", 1, 6], ["アルファ米", 1300, "food", 1, 5], ["レトルトカレー", 21, "food", 1, 3], ["カセットボンベ", 2000, "other", 0, 3]].forEach(([a, d, k, per, qty]) => item(a, d, { storage: "pantry", reserve: true, reserveKind: k, per, qty }));
    ["鶏むね肉", "牛乳", "卵", "ほうれん草", "鮭", "納豆", "にんじん", "ヨーグルト", "玉ねぎ", "ウインナー", "しめじ", "牛乳", "鶏もも", "キムチ", "バナナ", "卵", "チーズ", "豆腐"].forEach((a, i) => item(a, -2, { status: "used", closedAt: now - (i + 1) * DAY * 0.6, addedAt: now - (i + 6) * DAY, remaining: 0 }));
    [["レタス", 198], ["豆腐", 178]].forEach(([a, price], i) => item(a, -3, { status: "discarded", closedAt: now - (i + 2) * DAY, price }));
    item("牛肉", -30, { status: "discarded", closedAt: now - 32 * DAY, price: 1240 });
    [["しめじ", "recipe", "鮭のホイル焼きに使う"], ["牛乳", "forecast", ""], ["食パン", "staple", ""], ["バナナ", "manual", ""], ["玉ねぎ", "manual", "", true]].forEach(([name, reason, note, checked = false], i) => set(`fridges/f1/shopping/s${i}`, { name, reason, note, checked, kind: "food", addedBy: "u2", addedAt: now - (9 - i) * 1e5, doneAt: checked ? now : null }));
    set("fridges/f1/shopping/s9", { name: "食器用洗剤", reason: "manual", note: "", checked: false, kind: "daily", addedBy: "u1", addedAt: now, doneAt: null });
    [["麻婆豆腐", 1, 1], ["親子丼", 1, 1], ["鮭のホイル焼き", 0, 1], ["カレー", 1, 0]].forEach(([title, a, b], i) => set(`fridges/f1/meals/m${i}`, { title, date: ymd(-i * 2 - 1), photo: null, again: { u1: !!a, u2: !!b }, by: "u1", at: now - (i * 2 + 1) * DAY }));
    const R = (title, minutes, ingredients, steps, kind) => ({ title, minutes, servings: 2, ingredients: ingredients.map(([name, amount]) => ({ name, amount })), steps, kind });
    const stew = R("鶏むね肉とほうれん草のクリーム煮", 25, [["鶏むね肉", "1枚"], ["ほうれん草", "1/2束"], ["牛乳", "200ml"], ["にんじん", "1/2本"], ["バター", "15g"], ["小麦粉", "大さじ2"], ["コンソメ", "小さじ1"]], ["鶏むね肉とにんじんを一口大に切る", "フライパンにバターを溶かし、鶏肉を中火で5分焼く", "小麦粉をふり入れて粉っぽさがなくなるまで炒める", "牛乳とコンソメを加え、弱火で10分煮る", "ほうれん草を入れて1〜2分煮て、塩こしょうで味をととのえる"], "stew");
    set("fridges/f1/recipes/r1", { ...stew, source: "ai", savedBy: "u1", savedAt: now - DAY });
    set("fridges/f1/recipes/r2", { ...R("ぶり大根", 40, [["ぶり", "2切れ"], ["大根", "1/2本"], ["しょうが", "1かけ"]], ["大根を下ゆでする", "ぶりと一緒に20分煮る"], "nikujaga"), source: "photo", savedBy: "u2", savedAt: now - 2 * DAY });
    set("fridges/f1/recipes/r3", { ...R("ホットケーキ", 15, [["ホットケーキミックス", "200g"], ["卵", "1個"], ["牛乳", "150ml"]], ["混ぜる", "弱火で3分焼き、裏返して2分焼く"], "other"), source: "ai", savedBy: "u2", savedAt: now - 3 * DAY });
    if (window.__plan) set(`fridges/f1/plans/${ymd(0)}`, { at: now, days: [stew, R("鮭としめじのホイル焼き", 20, [["鮭", "2切れ"], ["しめじ", "1袋"]], ["包んで15分焼く"], "foil"), R("豚こまの野菜炒め", 15, [["豚こま", "200g"], ["キャベツ", "1/4個"]], ["炒める"], "itame"), R("肉じゃが", 35, [["じゃがいも", "3個"], ["豚肉", "150g"]], ["煮る"], "nikujaga"), R("冷ややっこ", 5, [["豆腐", "1丁"]], ["切る"], "hiyayakko")].map((r, i) => ({ date: ymd(i), title: r.title, servings: 2, recipe: r })) });
    if (window.__away) [0, 1, 2, 3].forEach((d) => set(`fridges/f1/dinners/${ymd(d)}`, { date: ymd(d), ans: { u1: "skip", u2: "skip" }, at: now }));
    else set(`fridges/f1/dinners/${ymd(1)}`, { date: ymd(1), ans: { u1: "late" }, at: now });
  }
}
const rc = (d, items, by = "u1") => set(`households/h1/receipts/r${d}${by}`, { date: now - d * DAY, createdAt: now - d * DAY, createdBy: by, store: "スーパー", items: items.map(([name, price, category]) => ({ name, price, category })) });
rc(88, [["ｴﾘｴｰﾙ ﾄｲﾚｯﾄ 12R", 598, "DAILY"]], "u2"); rc(58, [["トイレットペーパー", 598, "DAILY"]], "u2"); rc(29, [["エリエール トイレット", 598, "DAILY"]], "u2");
if (window.__old) { // 半年以上前の記録と、前に取り込んだレシート
  set("fridges/f1/items/old", { ...db.get("fridges/f1/items/i001"), name: "すいか", status: "used", closedAt: now - 200 * DAY, addedAt: now - 205 * DAY });
  set("fridges/f1/meals/old", { title: "冷やし中華", date: ymd(-200), photo: null, again: {}, by: "u1", at: now - 200 * DAY });
  rc(40, [["キャベツ", 158, "FOOD"]]); set("fridges/f1/receiptImports/r40u1", { importedAt: now - 40 * DAY, by: "u1" });
}
if (window.__receipt) rc(0.2, [["ｷｬﾍﾞﾂ", 158, "FOOD"], ["ハム", 298, "FOOD"], ["洗剤", 300, "DAILY"]]);
set("households/h1/budgets/2026-01", { categories: { FOOD: 40000 } });
const RC = { recipes: [{ title: "鶏むね肉とほうれん草のクリーム煮", kind: "stew", minutes: 25, servings: 2, ingredients: [["鶏むね肉", "1枚"], ["ほうれん草", "1/2束"], ["牛乳", "200ml"], ["バター", "15g"], ["小麦粉", "大さじ2"]].map(([name, amount]) => ({ name, amount })), steps: ["1. 鶏むね肉を一口大に切る", "2. フライパンにバターを溶かし、中火で5分焼く", "3. 牛乳を加え、弱火で10分煮る"] }, { title: "鮭としめじのホイル焼き", kind: "foil", minutes: 20, servings: 2, ingredients: [{ name: "鮭", amount: "2切れ" }, { name: "しめじ", amount: "1袋" }], steps: ["包む", "フライパンで15分蒸し焼きにする"] }, { title: "ウインナーときゅうりのサラダ", kind: "salad", minutes: 10, servings: 2, ingredients: [{ name: "ウインナー", amount: "4本" }, { name: "きゅうり", amount: "1本" }], steps: ["切って混ぜる"] }] };
window.__answer = async (model, prompt) => {
  if (window.__fail) { const f = window.__fail(model); if (f) throw f; }
  if (/印字された賞味期限/.test(prompt)) return JSON.stringify({ items: [{ name: "牛乳", text: `${ymd(9).slice(2).replace(/-/g, ".")}`, date: ymd(9) }, { name: "絹豆腐", text: ymd(6).slice(5).replace("-", "."), date: null }, { name: "ロースハム", text: "", date: null }, { name: "ヨーグルト", text: `${ymd(-2).slice(2).replace(/-/g, ".")}`, date: null }] });
  if (/棚の写真です/.test(prompt)) return '{"items":["鶏むね肉","もやし","牛乳","ほうれん草","鮭","カレー","ヨーグルト","ウインナー","きゅうり","納豆","卵","にんじん","キムチ","チーズ","味噌","豚肉","豆腐","レタス","ブロッコリー"]}';
  if (/レシピが写った画像/.test(prompt)) return JSON.stringify({ recipes: [{ title: "豚バラ大根", kind: "nikujaga", minutes: null, servings: 3, ingredients: [{ name: "豚バラ", amount: "250g" }, { name: "大根", amount: "1/2本" }, { name: "オイスターソース", amount: "大さじ1" }], steps: ["① 大根を2cm厚に切る", "② 豚バラを焼き、大根を加えて15分煮る"] }] });
  if (/夕食の献立/.test(prompt)) { const n = +/合計(\d+)件/.exec(prompt)[1]; return JSON.stringify({ recipes: Array.from({ length: n }, (_, i) => RC.recipes[i % 3]) }); }
  if (/の作り方を/.test(prompt)) return JSON.stringify({ recipes: [{ title: /「(.+?)」/.exec(prompt)[1], kind: "nikujaga", minutes: 35, servings: 2, ingredients: [{ name: "じゃがいも", amount: "3個" }, { name: "牛肉", amount: "150g" }, { name: "玉ねぎ", amount: "1個" }, { name: "しらたき", amount: "1袋" }], steps: ["切る", "煮汁を加えて20分煮る"] }] });
  return JSON.stringify(RC);
};
