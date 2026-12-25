// 計算ロジック 第3弾（印字の期限・学習・備蓄・日用品・タイマー・夕飯・指示文）。画面や Firebase には触らない
import { addDays, canon, computeExpiry, daysLeft, defaultStorage, isSoon, jstDate, keyOf, lookup, normalizeName, sameFood } from "./core.js";

const pad = (n) => String(n).padStart(2, "0");
const md = (ymd) => `${+ymd.slice(5, 7)}/${+ymd.slice(8, 10)}`;
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const ymdOf = (y, m, d) => (y >= 2024 && y <= 2049 && m >= 1 && m <= 12 && d >= 1 && d <= lastDay(y, m) ? `${y}-${pad(m)}-${pad(d)}` : null);

// ======================= 印字の期限 =======================
// 後読み (?<!) は古い iPhone でファイルごと動かなくなるので使わない
/** パッケージに印字された期限を YYYY-MM-DD にする。読めなければ null */
export function parsePrintedDate(text, today) {
  const s = String(text ?? "").normalize("NFKC");
  // 年月日がそろった書き方。形が合っていて日付としておかしい物は、ほかの読み方をせずに「読めない」とする
  for (const re of [
    /(?:^|\D)(20\d{2})\s*[年./\-\s]\s*(\d{1,2})\s*[月./\-\s]\s*(\d{1,2})(?!\d)/g,
    /(?:^|\D)(\d{2})\s*[年./\-\s]\s*(\d{1,2})\s*[月./\-\s]\s*(\d{1,2})(?!\d)/g,
    /(?:^|\D)(20\d{2})(\d{2})(\d{2})(?!\d)/g,
    /(?:^|\D)(\d{2})(\d{2})(\d{2})(?!\d)/g,
  ]) {
    const all = [...s.matchAll(re)];
    for (const [, y, m, d] of all) { const v = ymdOf(+y < 100 ? 2000 + +y : +y, +m, +d); if (v) return v; }
    if (all.length) return null;
  }
  const ym = /(?:^|\D)(20\d{2})\s*[年./\-]\s*(\d{1,2})(?!\d)/.exec(s);
  if (ym) return ymdOf(+ym[1], +ym[2], 1) && ymdOf(+ym[1], +ym[2], lastDay(+ym[1], +ym[2]));
  const two = /(?:^|\D)(\d{1,2})\s*[年月./]\s*(\d{1,2})(?!\d)/.exec(s);
  if (!two) return null;
  const a = +two[1], b = +two[2];
  if (a <= 12) { // 月日。60日前までは「切れたばかり」、それより前なら来年
    const y = +today.slice(0, 4), near = [y - 1, y, y + 1].map((x) => ymdOf(x, a, b)).filter(Boolean).find((v) => daysLeft(v, today) >= -60);
    return near ?? null;
  }
  return b >= 1 && b <= 12 ? ymdOf(2000 + a, b, lastDay(2000 + a, b)) : null; // 年月
}

// ======================= 期限の目安と学習 =======================
export const learnKey = (name, storage, opened) => `${keyOf(canon(name)) || canon(name)}|${storage}|${opened ? "o" : "c"}`;
/** ダイヤルで直した日数を平均に加える。覚えないほうがよい値は null */
export function learnAdd(learn, key, days) {
  if (!(days > 0 && days <= 1000)) return null;
  const { d = 0, n = 0 } = learn?.[key] || {}, k = Math.min(n, 7);
  return { d: Math.round(((d * k + days) / (k + 1)) * 10) / 10, n: k + 1 };
}
/** 期限を決める：印字 → 学習した目安 → 目安表 */
export function expiryOf({ name, baseDate, storage, opened = false, printed = null, learn = {} }) {
  const std = computeExpiry({ name, baseDate, storage, opened });
  if (printed && storage !== "freezer") {
    const after = lookup(name).entry.opened;
    const limit = opened && typeof after === "number" ? addDays(baseDate, after) : printed;
    return { expiry: limit < printed ? limit : printed, matched: std.matched, learned: false };
  }
  const l = learn?.[learnKey(name, storage, opened)];
  if (l?.n >= 2) return { expiry: addDays(baseDate, Math.round(l.d)), matched: true, learned: true };
  return { ...std, learned: false };
}

// ======================= 在庫の棚 =======================
export function leftLabel(expiry, today) {
  const d = daysLeft(expiry, today), m = `${+expiry.slice(5, 7)}月`;
  if (d === 0) return "きょうまで";
  if (d < 0) return `${-d}日すぎた`;
  if (d <= 44) return `あと${d}日`;
  return d < 300 ? `${m}まで` : `${expiry.slice(0, 4)}年${m}`;
}
export function shelves(items, today) {
  const on = items.filter((i) => i.status === "active").sort((a, b) => a.expiry.localeCompare(b.expiry));
  const mine = on.filter((i) => !i.reserve), d = (i) => daysLeft(i.expiry, today), at = (s) => mine.filter((i) => i.storage === s);
  return {
    // 今日使う物が主役。過ぎた物（新しい順）、あしたの物が続く
    urgent: [...mine.filter((i) => d(i) === 0), ...mine.filter((i) => d(i) < 0).reverse(), ...mine.filter((i) => d(i) === 1)], week: at("fridge").filter((i) => d(i) > 1 && d(i) <= 7), later: at("fridge").filter((i) => d(i) > 7),
    freezer: at("freezer"), pantry: at("pantry"), reserve: on.filter((i) => i.reserve),
  };
}

// ======================= 備蓄 =======================
const WATER = /天然水|ミネラルウォーター|飲料水|保存水|^お?水(?=$|[\s\d×x])/i;
const GOODS = /ボンベ|電池|ライト|懐中電灯|ランタン|簡易|コンロ|カイロ|ろうそく|マスク|充電|ラジオ/;
export function reserveGuess(name) {
  const s = String(name).normalize("NFKC").trim();
  if (WATER.test(s)) {
    const l = /([\d.]+)\s*(?:L|リットル)/i.exec(s.replace(/ml/gi, "㎖")), ml = /([\d.]+)\s*(?:ml|ミリ)/i.exec(s);
    return { kind: "water", per: l ? +l[1] : ml ? +ml[1] / 1000 : 2 };
  }
  return GOODS.test(s) || isDaily(s) ? { kind: "other", per: 0 } : { kind: "food", per: 1 };
}
/** 必要量：水は1人1日3L、食べ物は1人1日3食（農林水産省の家庭備蓄の目安） */
export function reserveTotals(items, { people, days }) {
  const sum = (k) => Math.round(items.filter((i) => i.reserveKind === k).reduce((s, i) => s + (i.qty ?? 1) * (i.per ?? 0), 0) * 10) / 10;
  const need = people * days * 3;
  return { water: { have: sum("water"), need }, food: { have: sum("food"), need }, other: items.filter((i) => i.reserveKind === "other").reduce((s, i) => s + (i.qty ?? 1), 0) };
}
export function reserveNotice(expiry, today) {
  const d = daysLeft(expiry, today);
  return d === 30 || d === 14 || d === 7 || (d >= 0 && d <= 2);
}

// ======================= 日用品 =======================
// [一般名, 見分ける言葉（normalizeName 後の部分一致）, 食品と間違えないための除外]
const DAILY = [
  ["トイレットペーパー", "トイレットペーパー,トイレット"], ["ウェットティッシュ", "ウェットティッシュ,ウエットティッシュ,除菌シート"], ["ティッシュ", "ティッシュ,ティシュー"],
  ["キッチンペーパー", "キッチンペーパー,キッチンタオル"], ["食器用洗剤", "食器用洗剤,食洗機,キュキュット,ジョイコン,除菌ジョイ,ファミリーフレッシュ,チャーミー"],
  ["柔軟剤", "柔軟剤,ハミング,レノア,ソフラン"], ["漂白剤", "漂白剤,ハイター"], ["洗濯洗剤", "洗濯洗剤,洗濯用洗剤,アタック,アリエール,ナノックス,ボールド,エマール"],
  ["トイレの洗剤", "トイレマジックリン,トイレクイックル,サンポール,ドメスト,トイレ用洗剤"], ["お風呂の洗剤", "バスマジックリン,風呂用洗剤,お風呂の洗剤"], ["カビ取り剤", "カビキラー,カビ取り"],
  ["シャンプー", "シャンプー"], ["コンディショナー", "コンディショナー,リンス,トリートメント"], ["ボディソープ", "ボディソープ,ボディーソープ"], ["ハンドソープ", "ハンドソープ,キレイキレイ,ミューズ"], ["洗顔料", "洗顔"],
  ["歯ブラシ", "歯ブラシ,ハブラシ"], ["歯磨き粉", "歯磨,ハミガキ,歯みがき"], ["ラップ", "サランラップ,クレラップ,食品用ラップ"], ["アルミホイル", "アルミホイル,アルミホイル"], ["ゴミ袋", "ゴミ袋,ごみ袋,ポリ袋"], ["保存袋", "ジップロック,保存袋,フリーザーバッグ"],
  ["スポンジ", "スポンジ", "ケーキ"], ["掃除シート", "クイックルワイパー,フロアシート,掃除シート"], ["入浴剤", "入浴剤,バスクリン,バスロマン"], ["生理用品", "ナプキン,生理用品,ロリエ"], ["マスク", "マスク", "メロン"],
  ["乾電池", "電池"], ["電球", "電球"], ["綿棒", "綿棒"], ["カミソリ", "カミソリ"], ["化粧水", "化粧水"], ["消臭剤", "消臭剤,消臭力,ファブリーズ"], ["カイロ", "カイロ"], ["洗剤", "洗剤"],
].map(([name, keys, not]) => ({ name, keys: keys.split(",").map(normalizeName), not: not && normalizeName(not) }));
export function dailyName(line) {
  const n = normalizeName(line);
  if (/^らっぷ(\d|$)/.test(n)) return "ラップ";
  return DAILY.find((g) => g.keys.some((k) => n.includes(k)) && !(g.not && n.includes(g.not)))?.name ?? null;
}
export const isDaily = (name) => dailyName(name) !== null;
export const isDailyRow = (s) => (s.kind ? s.kind === "daily" : isDaily(s.name));

export const isSnoozed = (snooze, name, today) => Object.entries(snooze || {}).some(([k, until]) => until > today && canon(k) === canon(name));

/** 家計簿の日用品の行から、買う間隔を平均して3日以内に切れそうな物を出す */
export function dailyForecast(receipts, { shopping, snooze, today }) {
  const days = new Map();
  for (const r of receipts) for (const i of r.items || []) {
    const name = i.category === "DAILY" && dailyName(i.name);
    if (name) days.set(name, (days.get(name) || new Set()).add(jstDate(r.date)));
  }
  const out = [], open = shopping.filter((s) => !s.checked);
  for (const [name, set] of days) {
    const d = [...set].sort();
    if (d.length < 2) continue;
    const last = d.at(-1), every = Math.round(daysLeft(last, d[0]) / (d.length - 1)), next = addDays(last, every);
    if (every < 7 || next > addDays(today, 3) || addDays(last, every * 3) < today) continue;
    if (isSnoozed(snooze, name, today) || open.some((s) => dailyName(s.name) === name || canon(s.name) === canon(name))) continue;
    out.push({ name, last, next, every });
  }
  return out;
}

// ======================= 材料・タイマー・夕飯 =======================
const SAME_SEASONING = { 料理酒: "酒", 日本酒: "酒", 穀物酢: "酢", 米酢: "酢", 食塩: "塩", 油: "サラダ油", 胡椒: "こしょう", 白砂糖: "砂糖", 上白糖: "砂糖" };
const seasoning = (n) => canon(SAME_SEASONING[String(n).trim()] || n);
const BASICS = ["塩", "こしょう", "塩こしょう", "サラダ油", "ごま油", "オリーブオイル", "砂糖", "醤油"];
const ALWAYS = ["水", "お湯", "湯", "氷"].map(canon);
function hasSeasoning(list, name) {
  const n = seasoning(name);
  return list.some((p) => { const q = seasoning(p); return q === n || (q.length > 1 && n.length > 1 && (q.includes(n) || n.includes(q))); });
}
/** レシピの「豚肉」は豚こまでも豚バラでもよい（逆は別の物とみなす） */
const MEAT = ["豚肉", "鶏肉", "牛肉", "ひき肉"].map(canon);
const fits = (need, have) => sameFood(have, need) || (MEAT.includes(canon(need)) && lookup(have).matched && lookup(have).entry === lookup(need).entry);
/** 在庫にも家の調味料にも無い材料。調味料が未登録のうちは基本の調味料だけ「ある」とみなす */
export function missingFor(recipe, stock, pantry = []) {
  const shelf = pantry.length ? pantry : BASICS;
  return (recipe.ingredients || []).map((g) => g.name).filter((n) => !ALWAYS.includes(canon(n)) && !hasSeasoning(shelf, n))
    .filter((n) => !stock.some((i) => i.status === "active" && fits(n, i.name)));
}
/** 材料に当たる在庫（期限の近い順に1つ） */
export const stockFor = (name, stock) => stock.filter((i) => i.status === "active" && !i.reserve && fits(name, i.name)).sort((a, b) => a.expiry.localeCompare(b.expiry))[0] ?? null;

/** 冷蔵庫の写真と在庫の見くらべ。「卵」と「たまご」、「豚肉」と「豚こま」は同じ物とみなす */
export function photoMatch(names, stock, storage) {
  const pool = stock.filter((i) => i.status === "active" && i.storage === storage), matched = [], toAdd = [];
  for (const n of names) { const at = pool.findIndex((i) => fits(n, i.name)); if (at >= 0) matched.push(pool.splice(at, 1)[0]); else toAdd.push(n); }
  return { toAdd, missing: pool, matched };
}
/** 分量の書き方から、買った1つ分のどれくらいを使うかの見当（0.25・0.5・1） */
export function useGuess(name, amount) {
  const a = String(amount ?? "").normalize("NFKC").replace(/⁄/g, "/"), ml = /(\d+)\s*(?:ml|cc)/i.exec(a), pc = /^(\d+)\s*個/.exec(a);
  if (/1\/2|半/.test(a)) return 0.5;
  if (/1\/[3-9]|大さじ|小さじ|少々|適量|つまみ|かけ|片/.test(a)) return 0.25;
  if (ml) return +ml[1] <= 250 ? 0.25 : +ml[1] <= 600 ? 0.5 : 1;
  if (pc && canon(name).includes("卵")) return +pc[1] <= 3 ? 0.25 : +pc[1] <= 6 ? 0.5 : 1; // 10個入りとみる
  return 1;
}

/** 手順の文から時間を拾ってタイマーにする。幅のある時間は短いほう */
export function stepTimers(text) {
  const s = String(text ?? "").normalize("NFKC"), unit = { 時間: 3600, 分: 60, 秒: 1 }, out = [];
  for (const m of s.matchAll(/(\d+)(?:\s*[〜~\-–]\s*(\d+))?\s*(時間|分|秒)(半)?(?:\s*(\d+)\s*(分|秒))?/g)) {
    const [all, a, b, u, half, a2, u2] = m;
    if (u === "分" && /^(の\s*\d|量|目|づき)/.test(s.slice(m.index + all.length))) continue; // 2分の1 など
    if (u2 === "分" && u !== "時間") continue;
    out.push({ label: `${a}${b ? `〜${b}` : ""}${u}${half || ""}${a2 ? a2 + u2 : ""}`, sec: +a * unit[u] + (half ? unit[u] / 2 : 0) + (a2 ? +a2 * unit[u2] : 0) });
  }
  return out;
}

export function dinnerCount(ids, ans = {}) {
  const c = { eat: 0, late: 0, skip: 0 };
  ids.forEach((id) => c[ans?.[id] in c ? ans[id] : "eat"]++);
  return { ...c, servings: c.eat + c.late };
}
const FREEZABLE = /鶏|豚|牛(?!乳)|ひき肉|挽肉|鮭|さけ|さば|ぶり|たら|魚|えび|海老|いか|ぱん(?!な)|しめじ|えのき|まいたけ|しいたけ|きのこ|油揚げ|ういんなー|べーこん|そーせーじ|納豆|ごはん|ご飯|餃子|ぎょうざ/;
/** 期限までに家で夕飯を食べる日が1日も無い物は冷凍をすすめる */
export function freezeAdvice(items, dinners, ids, today) {
  return items.filter((i) => i.status === "active" && !i.reserve && i.storage === "fridge" && FREEZABLE.test(canon(i.name))).filter((i) => {
    const d = daysLeft(i.expiry, today);
    if (d < 0 || d > 6) return false;
    for (let k = 0; k <= d; k++) if (dinnerCount(ids, dinners[addDays(today, k)]?.ans).servings > 0) return false;
    return true;
  }).map((item) => ({ item, until: expiryOf({ name: item.name, baseDate: today, storage: "freezer" }).expiry }));
}

// ======================= 買い物・記録 =======================
/** 「買い物を終える」：食品は在庫へ、日用品は消すだけ */
export function finishShopping(shopping, items) {
  const done = shopping.filter((s) => s.checked), food = done.filter((s) => !isDailyRow(s));
  // 前の版のアプリは、チェックした瞬間に在庫へ入れていた。それを二重に入れない
  const already = (s) => items.some((i) => i.status === "active" && i.source === "shopping" && sameFood(i.name, s.name) && Math.abs((i.addedAt || 0) - (s.doneAt || 0)) < 60000);
  return { toStock: food.filter((s) => !already(s)), daily: done.filter(isDailyRow), remove: done.map((s) => s.id) };
}
export function monthLog(history, ym) {
  const [y, m] = ym.split("-").map(Number), prev = m === 1 ? `${y - 1}-12` : `${y}-${pad(m - 1)}`;
  const at = (k) => history.filter((i) => i.closedAt && (i.status === "used" || i.status === "discarded") && jstDate(i.closedAt).slice(0, 7) === k).sort((a, b) => b.closedAt - a.closedAt);
  const lost = (l) => l.filter((i) => i.status === "discarded"), yen = (l) => lost(l).reduce((s, i) => s + (i.price || 0), 0);
  const list = at(ym), eaten = list.filter((i) => i.status === "used");
  return { total: list.length, eaten: eaten.length, lost: lost(list).length, yen: yen(list), prevYen: yen(at(prev)), foods: [...eaten, ...lost(list)].map((i) => ({ name: i.name, lost: i.status === "discarded" })) };
}

// ======================= AI への指示と答え =======================
const WEATHER = { cold: "今日は寒いので、温まる料理（鍋・スープ・煮込み）を優先", hot: "今日は暑いので、さっぱりした料理や火をあまり使わない料理を優先", rain: "今日は雨なので、買い足しなしで作れる料理を優先" };
const shape = (kinds) => `次の形のJSONだけを返してください。{"recipes":[{"title":"料理名","kind":"${kinds[0]?.id || "other"}","minutes":15,"servings":2,"ingredients":[{"name":"豆腐","amount":"1丁"}],"steps":["手順1","手順2"]}]}
"kind"はできあがりの見た目に一番近い物を次から1つ選ぶ。どれも似ていなければ other：${kinds.map((k) => `${k.id}=${k.label}`).join("、")}
手順は1つの動作ごとに分け、加熱や放置の時間は「10分煮る」のように数字で書く。`;
export function recipePrompt({ items, today, dislikes = [], conditions = [], servings = 2, weather = null, perDay = null, budget = null, liked = [], mode = "useup", dish = "", pantry = [], tools = [], kinds = [] }) {
  const sorted = items.filter((i) => i.status === "active" && !i.reserve).sort((a, b) => a.expiry.localeCompare(b.expiry)), soon = sorted.filter((i) => isSoon(i.expiry, today)).map((i) => i.name);
  const cook = (perDay || []).filter((d) => d.servings > 0), L = [];
  if (mode === "dish") L.push(`「${dish}」の作り方を${servings}人分で1件、材料と手順をください。`);
  else if (mode === "week") L.push(`冷蔵庫の在庫を期限の近い順に使い切る夕食の献立を考えてください。${cook.map((d) => `${md(d.date)}は${d.servings}人分`).join("、")}。この順に1日1件、合計${cook.length}件。`);
  else L.push(`冷蔵庫の在庫で作れる夕食の料理を${servings}人分で3件提案してください。3件は味つけや作り方が似ないようにしてください。`);
  L.push(`在庫（期限の近い順）：${sorted.map((i) => `${i.name}（${i.expiry}）`).join("、") || "なし"}`);
  if (soon.length && mode !== "dish") L.push(`優先して使う食材：${soon.join("、")}`);
  if (pantry.length) L.push(`家にある調味料：${pantry.join("、")}。できるだけこれだけで味つけする`);
  if (tools.length) L.push(`使える道具：${tools.join("、")}。これ以外の道具が要る料理は出さない`);
  if (dislikes.length) L.push(`使わない食材（苦手）：${dislikes.join("、")}`);
  if (conditions.length) L.push(`条件：${conditions.join("、")}`);
  if (weather && mode !== "dish") L.push(WEATHER[weather]);
  if (budget != null) L.push(`今月の食費の残りは1日あたり約${budget}円。買い足しはその範囲で`);
  if (liked.length && mode !== "dish") L.push(`2人が「また作りたい」と言った料理（好みの参考）：${liked.join("、")}`);
  L.push(shape(kinds));
  return L.join("\n");
}
export const recipeImagePrompt = (kinds) => `料理のレシピが写った画像です（複数枚なら続き）。書かれている料理名・時間・人数・材料と分量・手順を読み取ってください。書かれていない項目は作らず、時間と人数が無ければ null、手順が無ければ空にしてください。広告やコメントは無視してください。\n${shape(kinds)}`;
export const datePrompt = () => `食品のパッケージを並べて撮った写真です。食品ごとに、品名（「牛乳」「絹豆腐」のような日本語の短い一般名）と、印字された賞味期限・消費期限を読み取ってください。
次の形のJSONだけを返してください。{"items":[{"name":"牛乳","text":"26.12.28","date":"2026-12-28"}]}
textは印字のとおりに写す。期限が見えない・読めない物は text を "" 、date を null にする。推測で日付を作らない。製造日や製造番号は期限ではない。食品でない物は含めない。`;

function jsonIn(text) {
  const t = String(text ?? ""), a = t.indexOf("{"), b = t.lastIndexOf("}");
  try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; }
}
const num = (v) => { const m = /\d+/.exec(String(v ?? "").normalize("NFKC")); return m ? +m[0] : null; };
const str = (v) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");
const unnumber = (s) => s.replace(/^\s*(?:\d{1,2}\s*[.．、)）:：]|[①-⑳])\s*/, "").trim();
export function parseRecipeList(text) {
  const list = jsonIn(text)?.recipes;
  if (!Array.isArray(list)) return [];
  return list.filter((r) => str(r?.title)).map((r) => ({
    title: str(r.title), minutes: num(r.minutes), servings: num(r.servings),
    ingredients: (Array.isArray(r.ingredients) ? r.ingredients : []).map((g) => (typeof g === "string" ? { name: g.trim(), amount: "" } : { name: str(g?.name), amount: str(g?.amount) })).filter((g) => g.name),
    steps: (Array.isArray(r.steps) ? r.steps : String(r.steps ?? "").split("\n")).map((s) => unnumber(str(s))).filter(Boolean), kind: str(r.kind),
  }));
}
export function parseDated(text, today) {
  const list = jsonIn(text)?.items;
  return (Array.isArray(list) ? list : []).filter((i) => str(i?.name)).map((i) => ({ name: str(i.name), date: parsePrintedDate(i.text, today) ?? parsePrintedDate(i.date, today), storage: defaultStorage(str(i.name)) }));
}
