// 計算ロジック（Android 版・通知ジョブと同じ仕様。テスト：node --test）
let table = null;
let index = [];

export function normalizeName(name) {
  return String(name ?? "")
    .normalize("NFKC")
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s・,，.。、()（）［］\[\]「」【】/／\-]/g, "")
    .toLowerCase();
}

export function initShelf(json) {
  table = json;
  index = json.entries
    .flatMap((entry, order) => entry.keys.map((k) => ({ key: normalizeName(k), entry, order })))
    .sort((a, b) => b.key.length - a.key.length || a.order - b.order);
}

export function lookup(name) {
  const n = normalizeName(name);
  if (n) for (const { key, entry } of index) if (n.includes(key)) return { entry, matched: true };
  return { entry: table.default, matched: false };
}

export function addDays(ymd, days) {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function computeExpiry({ name, baseDate, storage, opened }) {
  const { entry, matched } = lookup(name);
  let days = typeof entry[storage] === "number" ? entry[storage] : entry[entry.storage];
  if (typeof days !== "number") days = table.default[storage];
  if (opened && typeof entry.opened === "number") days = Math.min(days, entry.opened);
  return { expiry: addDays(baseDate, days), matched };
}

export const defaultStorage = (name) => lookup(name).entry.storage || "fridge";

export const dialStep = (ymd, steps) => addDays(ymd, steps);
export const daysLeft = (expiry, today) => Math.round((Date.parse(expiry) - Date.parse(today)) / 86400000);
export function daysLeftLabel(expiry, today) {
  const d = daysLeft(expiry, today);
  return d === 0 ? "今日まで" : d > 0 ? `あと${d}日` : `${-d}日過ぎ`;
}
export const isSoon = (expiry, today) => daysLeft(expiry, today) <= 2;

export function photoDiff(detected, stock, storage) {
  const pool = stock.filter((i) => i.status === "active" && i.storage === storage);
  const matched = [], toAdd = [];
  for (const name of detected) {
    const n = normalizeName(name);
    const at = !n ? -1 : pool.findIndex((i) => {
      const s = normalizeName(i.name);
      return s && (s === n || s.includes(n) || n.includes(s));
    });
    if (at >= 0) matched.push(pool.splice(at, 1)[0]); else toAdd.push(name);
  }
  return { toAdd, missing: pool, matched };
}

export const mergePlan = (from) => from.filter((i) => i.status === "active").map(({ id, ...rest }) => rest);

export const jstDate = (ms) => new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 10);

export function receiptToItems(receipt, { now }) {
  const baseDate = jstDate(receipt.date);
  return (receipt.items || [])
    .filter((i) => i.category === "FOOD" && Number(i.price) > 0)
    .map((i) => {
      const storage = defaultStorage(i.name);
      const { expiry, matched } = computeExpiry({ name: i.name, baseDate, storage, opened: false });
      return { name: i.name, storage, qty: 1, unit: "", expiry, baseDate, opened: false, manual: false, matched,
        source: "receipt", receiptId: receipt.id, price: Number(i.price), status: "active",
        addedBy: receipt.createdBy || "", addedAt: now, closedAt: null };
    });
}

export const todayJst = () => jstDate(Date.now());

// ======================= 第2弾・追加機能 =======================
const ALIASES = { "たまご": "卵", "玉子": "卵", "とうふ": "豆腐", "人参": "にんじん", "玉葱": "玉ねぎ", "たまねぎ": "玉ねぎ", "胡瓜": "きゅうり", "椎茸": "しいたけ", "生姜": "しょうが", "挽肉": "ひき肉", "みそ": "味噌", "しょうゆ": "醤油" };
const ALIAS_LIST = Object.entries(ALIASES).map(([a, b]) => [normalizeName(a), normalizeName(b)]);
export function canon(name) {
  let n = normalizeName(name);
  for (const [a, b] of ALIAS_LIST) n = n.split(a).join(b);
  return n;
}
export function keyOf(n) {
  for (const { key } of index) if (n.includes(key)) return key;
  return null;
}
/** 同じ食品か（表記ゆれ・包含・目安表の同じキー） */
export function sameFood(a, b) {
  const x = canon(a), y = canon(b);
  if (!x || !y) return false;
  if (x.includes(y) || y.includes(x)) return true;
  const kx = keyOf(x);
  return !!kx && kx === keyOf(y);
}

/** 使った割合（0–1）だけ残量を減らす。0 になったら使い切り */
export function consume(item, used) {
  const remaining = Math.max(0, Math.round(((item.remaining ?? 1) - used) * 100) / 100);
  return { remaining, status: remaining <= 0 ? "used" : "active" };
}

export function stockNote(name, stock) {
  const hits = stock.filter((i) => i.status === "active" && sameFood(i.name, name));
  if (!hits.length) return null;
  if (hits.length === 1 && (hits[0].remaining ?? 1) < 1) return "冷蔵庫に残り少し";
  return `冷蔵庫に残り${hits.length}個`;
}

const openShopping = (shopping) => shopping.filter((s) => !s.checked);

export function stapleMissing(staples, stock, shopping) {
  return staples.filter((n) => !stock.some((i) => i.status === "active" && sameFood(i.name, n)) &&
    !openShopping(shopping).some((s) => sameFood(s.name, n)));
}

/** 購入履歴（addedAt）の平均間隔から、2日以内に切れそうな物 */
export function forecast(history, stock, shopping, today) {
  const groups = new Map();
  for (const i of history) {
    if (!i.addedAt) continue;
    const k = canon(i.name);
    if (!groups.has(k)) groups.set(k, { name: i.name, days: new Set() });
    groups.get(k).days.add(jstDate(i.addedAt));
  }
  const limit = addDays(today, 2), out = [];
  for (const g of groups.values()) {
    const days = [...g.days].sort();
    if (days.length < 2) continue;
    const span = daysLeft(days.at(-1), days[0]);
    const next = addDays(days.at(-1), Math.round(span / (days.length - 1)));
    if (next > limit) continue;
    if (stock.some((i) => i.status === "active" && sameFood(i.name, g.name))) continue;
    if (openShopping(shopping).some((s) => sameFood(s.name, g.name))) continue;
    out.push({ name: g.name, next });
  }
  return out;
}

/** レシートの食費の行と、買い物中モードで入れた在庫（pendingReceipt）の突き合わせ */
export function matchReceipt(lines, pending) {
  const pool = [...pending], matched = [], rest = [];
  for (const line of lines) {
    const at = pool.findIndex((i) => sameFood(i.name, line.name));
    if (at >= 0) matched.push({ line, item: pool.splice(at, 1)[0] }); else rest.push(line);
  }
  return { matched, rest };
}

export function freezerFill(items, capacity) {
  const count = items.filter((i) => i.status === "active" && i.storage === "freezer").length;
  return { count, ratio: capacity > 0 ? count / capacity : 1 };
}

/** 期限切れ・当日の判断の目安。目安表の冷蔵日数が5以下なら消費期限扱い */
export function expiryGuide(name, expiry, today) {
  const d = daysLeft(expiry, today);
  if (d > 0) return null;
  const { entry } = lookup(name);
  const perishable = (typeof entry.fridge === "number" ? entry.fridge : 5) <= 5;
  if (perishable) {
    return d === 0
      ? "消費期限扱いの食品です。今日中に加熱して食べきるのがおすすめ。"
      : "消費期限扱いの食品です。期限を過ぎたら食べないでください。";
  }
  return d >= -7
    ? "賞味期限扱いの食品です。おいしく食べられる目安なので、におい・見た目に異常がなければ早めに食べきれます。"
    : "賞味期限から1週間以上たっています。におい・見た目・味をよく確かめ、少しでもおかしければ捨ててください。";
}

function monthStats(items, ym) {
  const inMonth = items.filter((i) => i.closedAt && jstDate(i.closedAt).slice(0, 7) === ym);
  const used = inMonth.filter((i) => i.status === "used").length;
  const disc = inMonth.filter((i) => i.status === "discarded");
  const total = used + disc.length;
  return { used, discarded: disc.length, usedRate: total ? used / total : 0, discardedYen: disc.reduce((s, i) => s + (i.price || 0), 0) };
}
export function lossReport(items, ym) {
  const [y, m] = ym.split("-").map(Number);
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  return { ...monthStats(items, ym), prev: monthStats(items, prev) };
}

/** 家計簿の食費予算の残り（予算はその月以前で最新のもの） */
export function budgetLeft(budgets, receipts, today) {
  const ym = today.slice(0, 7);
  const b = budgets.filter((x) => x.month <= ym).sort((a, z) => (a.month < z.month ? 1 : -1))[0];
  const budget = b?.categories?.FOOD;
  if (typeof budget !== "number") return null;
  const spent = receipts.filter((r) => jstDate(r.date).slice(0, 7) === ym)
    .flatMap((r) => r.items || []).filter((i) => i.category === "FOOD").reduce((s, i) => s + (Number(i.price) || 0), 0);
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const daysRemain = last - Number(today.slice(8, 10)) + 1;
  const left = budget - spent;
  return { budget, spent, left, perDay: Math.floor(Math.max(0, left) / daysRemain) };
}

export function weatherTag(maxTemp, rainMm) {
  if (typeof maxTemp !== "number") return null;
  if (maxTemp <= 10) return "cold";
  if (maxTemp >= 28) return "hot";
  if ((rainMm || 0) >= 5) return "rain";
  return null;
}

export function servingsFromCalendar(events, members) {
  let n = members;
  if (events.some((e) => /出張/.test(e.title || ""))) n -= 1;
  if (events.some((e) => /来客|お客/.test(e.title || ""))) n += 2;
  return Math.max(1, n);
}

const BASICS = ["塩", "こしょう", "胡椒", "水", "油", "サラダ油", "ごま油", "オリーブオイル", "砂糖", "醤油", "しょうゆ"].map(normalizeName);
export function missingIngredients(recipe, stock) {
  return (recipe.ingredients || []).map((g) => g.name)
    .filter((n) => !BASICS.includes(normalizeName(n)))
    .filter((n) => !stock.some((i) => i.status === "active" && sameFood(i.name, n)));
}

const WEATHER_TEXT = { cold: "今日は寒いので、温まる料理（鍋・スープ・煮込み）を優先", hot: "今日は暑いので、さっぱりした料理や火をあまり使わない料理を優先", rain: "今日は雨なので、買い足しなしで作れる料理を優先" };
export function buildRecipePrompt({ items, today, dislikes = [], conditions = [], servings = 2, weather = null, perDay = null, liked = [], mode = "useup", dish = "", days = 3 }) {
  const sorted = [...items].filter((i) => i.status === "active").sort((a, b) => a.expiry.localeCompare(b.expiry));
  const soon = sorted.filter((i) => isSoon(i.expiry, today)).map((i) => i.name);
  const lines = [];
  if (mode === "dish") lines.push(`「${dish}」の作り方を${servings}人分で1件、材料と手順をください。`);
  else if (mode === "week") lines.push(`冷蔵庫の在庫を期限の近い順に使い切る、${days}日分の夕食の献立を${servings}人分で考えてください（1日1件、合計${days}件）。`);
  else lines.push(`冷蔵庫の在庫で作れる料理を${servings}人分で3件提案してください。`);
  lines.push(`在庫（期限の近い順）：${sorted.map((i) => `${i.name}（${i.expiry}）`).join("、") || "なし"}`);
  if (soon.length && mode !== "dish") lines.push(`優先して使う食材：${soon.join("、")}`);
  if (dislikes.length) lines.push(`使わない食材（苦手）：${dislikes.join("、")}`);
  if (conditions.length) lines.push(`条件：${conditions.join("、")}`);
  if (weather) lines.push(WEATHER_TEXT[weather]);
  if (perDay != null) lines.push(`今月の食費の残りは1日あたり約${perDay}円。買い足しはその範囲で`);
  if (liked.length) lines.push(`2人が「また作りたい」と言った料理（好みの参考）：${liked.join("、")}`);
  lines.push('次の形のJSONだけを返してください。{"recipes":[{"title":"料理名","minutes":15,"servings":2,"ingredients":[{"name":"豆腐","amount":"1丁"}],"steps":["手順1","手順2"]}]}');
  return lines.join("\n");
}

export function parseRecipes(text) {
  try {
    const t = String(text);
    const r = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)).recipes;
    return Array.isArray(r) ? r.filter((x) => x && x.title) : [];
  } catch { return []; }
}
