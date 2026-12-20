// 食品管理 Web版（Android 版と同じ Firebase の冷蔵庫を読み書きする）
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, doc, collection, query, where,
  onSnapshot, getDoc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch, runTransaction, arrayUnion, arrayRemove,
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app-check.js";
import { getAI, getGenerativeModel, GoogleAIBackend } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-ai.js";
import { getMessaging, getToken, isSupported } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-messaging.js";
import { firebaseConfig, recaptchaSiteKey, vapidKey } from "./config.js";
import * as C from "./core.js";

C.initShelf(await (await fetch("shelf_life.json")).json());

const app = initializeApp(firebaseConfig);
if (recaptchaSiteKey) initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(recaptchaSiteKey), isTokenAutoRefreshEnabled: true });
const auth = getAuth(app);
const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
const ai = getAI(app, { backend: new GoogleAIBackend() });
const AI_MODEL = "gemini-3.5-flash";
const DEFAULT_LOC = { lat: 35.64, lon: 139.5 }; // 稲城

const $app = document.getElementById("app");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const LABEL = { fridge: "冷蔵", freezer: "冷凍", pantry: "常温" };
const REASON = { manual: "", recipe: "レシピ", staple: "常備品", forecast: "そろそろ切れそう" };
const CONDS = ["15分以内", "レンジだけ", "洗い物少なめ"];
const md = (ymd) => `${+ymd.slice(5, 7)}/${+ymd.slice(8, 10)}`;
const pct = (r) => `${Math.round((r ?? 1) * 100)}%`;

const S = {
  user: undefined, me: null, fridges: [], items: [], shopping: [], meals: [], history: [],
  tab: "stock", filter: null, modal: null, busy: false, toast: "", error: "", imported: false, autoAdded: false, shopMode: false,
  rq: { mode: "useup", conds: [], servings: null, dish: "", days: 7 }, recipes: null, ctx: null,
};
const subs = {};
function sub(name, fn) { subs[name]?.(); subs[name] = fn ? fn() : null; }
const current = () => S.fridges.find((f) => f.id === S.me?.activeFridgeId) || S.fridges[0] || null;
const col = (fid, name) => collection(db, "fridges", fid, name);
const itemsCol = (fid) => col(fid, "items");
const myName = () => S.me?.name || S.user?.displayName || "メンバー";
const newItem = (name, storage, source, extra = {}) => {
  const base = C.todayJst();
  const { expiry, matched } = C.computeExpiry({ name, baseDate: base, storage, opened: false });
  return { name: name.trim(), storage, qty: 1, unit: "", expiry, baseDate: base, opened: false, manual: false, matched, source,
    receiptId: null, price: null, status: "active", addedBy: S.user.uid, addedAt: Date.now(), closedAt: null, remaining: 1, pendingReceipt: false, ...extra };
};

function toast(msg) { S.toast = msg; render(); setTimeout(() => { S.toast = ""; render(); }, 3000); }
async function busy(fn) {
  S.busy = true; S.error = ""; render();
  try { await fn(); } catch (e) { S.error = e.message || String(e); toast(S.error); } finally { S.busy = false; render(); }
}

// ======================= 購読 =======================
onAuthStateChanged(auth, (u) => {
  S.user = u; S.me = null; S.fridges = []; S.items = []; S.imported = false; S.autoAdded = false;
  if (!u) { ["me", "fridges", "items", "shopping", "meals"].forEach((n) => sub(n)); render(); return; }
  sub("me", () => onSnapshot(doc(db, "users", u.uid), (s) => {
    const d = s.data() || {};
    S.me = { uid: u.uid, name: d.name, householdId: d.householdId, activeFridgeId: d.activeFridgeId, notifyHour: d.notifyHour ?? 18 };
    watchFridge(); maybeImport(); render();
  }));
  sub("fridges", () => onSnapshot(query(collection(db, "fridges"), where("members", "array-contains", u.uid)), (s) => {
    S.fridges = s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((f) => !f.archived).sort((a, b) => a.name.localeCompare(b.name, "ja"));
    watchFridge(); maybeImport(); render();
  }));
});

let watching = null;
let shoppingReady = false;
function watchFridge() {
  const f = current();
  if ((f?.id ?? null) === watching) return;
  watching = f?.id ?? null; S.autoAdded = false; S.recipes = null; shoppingReady = false; S.history = [];
  if (!f) { ["items", "shopping", "meals"].forEach((n) => sub(n)); S.items = []; return; }
  sub("items", () => onSnapshot(query(itemsCol(f.id), where("status", "==", "active")), (s) => {
    S.items = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.expiry.localeCompare(b.expiry));
    autoShopping(); render();
  }));
  sub("shopping", () => onSnapshot(col(f.id, "shopping"), (s) => {
    S.shopping = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.checked - b.checked) || (b.addedAt - a.addedAt));
    shoppingReady = true; autoShopping(); render();
  }));
  sub("meals", () => onSnapshot(col(f.id, "meals"), (s) => {
    S.meals = s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.at - a.at); render();
  }));
  loadHistory();
}

async function loadHistory() {
  const f = current(); if (!f) return;
  S.history = (await getDocs(itemsCol(f.id))).docs.map((d) => ({ id: d.id, ...d.data() }));
  autoShopping(); render();
}

/** 常備品の切れ・切れそうな物を買い物メモに自動で入れる（冷蔵庫を開いたとき1回） */
async function autoShopping() {
  const f = current();
  if (S.autoAdded || !f || !shoppingReady || !S.history.length) return;
  S.autoAdded = true;
  const today = C.todayJst();
  const add = [
    ...C.stapleMissing(f.staples || [], S.items, S.shopping).map((name) => ({ name, reason: "staple" })),
    ...C.forecast(S.history, S.items, S.shopping, today).map((p) => ({ name: p.name, reason: "forecast", note: `${md(p.next)}ごろ切れそう` })),
  ];
  const seen = new Set();
  const b = writeBatch(db); let n = 0;
  for (const a of add) {
    const k = C.normalizeName(a.name); if (seen.has(k)) continue; seen.add(k);
    b.set(doc(col(f.id, "shopping")), { name: a.name, reason: a.reason, note: a.note || "", checked: false, addedBy: S.user.uid, addedAt: Date.now(), doneAt: null }); n++;
  }
  if (n) { await b.commit(); toast(`買い物メモに${n}品を追加しました`); }
}

/** 家計簿のレシートを在庫に取り込む（開いたときに行う）。買い物中モードで入れた物には価格だけ付ける */
async function maybeImport() {
  const f = current();
  if (S.imported || !S.me?.householdId || !f) return;
  S.imported = true;
  const joinedAt = f.joinedAt?.[S.me.uid];
  if (!joinedAt) return;
  try {
    const snaps = await getDocs(query(collection(db, "households", S.me.householdId, "receipts"), where("createdBy", "==", S.me.uid)));
    let added = 0, priced = 0;
    for (const d of snaps.docs) {
      const r = d.data();
      if ((r.createdAt ?? 0) < joinedAt || typeof r.date !== "number") continue;
      const mark = doc(db, "fridges", f.id, "receiptImports", d.id);
      if ((await getDoc(mark)).exists()) continue;
      const pending = (await getDocs(query(itemsCol(f.id), where("pendingReceipt", "==", true)))).docs
        .map((x) => ({ id: x.id, ...x.data() })).filter((x) => x.status === "active");
      const food = (r.items || []).filter((i) => i.category === "FOOD" && Number(i.price) > 0);
      const { matched, rest } = C.matchReceipt(food, pending);
      const list = C.receiptToItems({ id: d.id, ...r, items: rest, createdBy: S.me.uid }, { now: Date.now() });
      const done = await runTransaction(db, async (t) => {
        if ((await t.get(mark)).exists()) return false;
        t.set(mark, { importedAt: Date.now(), by: S.me.uid });
        list.forEach((it) => t.set(doc(itemsCol(f.id)), it));
        matched.forEach(({ line, item }) => t.update(doc(itemsCol(f.id), item.id), { price: Number(line.price), receiptId: d.id, pendingReceipt: false }));
        return true;
      });
      if (done) { added += list.length; priced += matched.length; }
    }
    if (added || priced) toast(`レシートから${added}品を追加${priced ? `、${priced}品に価格を付けました` : ""}`);
  } catch (e) { console.warn("レシートの取り込みに失敗", e); }
}

// ======================= 外部の情報（天気・予算） =======================
async function weatherNow(f) {
  try {
    const { lat, lon } = f.location || DEFAULT_LOC;
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max,precipitation_sum&timezone=Asia%2FTokyo&forecast_days=1`;
    const j = await (await fetch(u)).json();
    return C.weatherTag(j.daily?.temperature_2m_max?.[0], j.daily?.precipitation_sum?.[0]);
  } catch { return null; }
}
async function budgetNow() {
  const hid = S.me?.householdId; if (!hid) return null;
  try {
    const budgets = (await getDocs(collection(db, "households", hid, "budgets"))).docs.map((d) => ({ month: d.id, ...d.data() }));
    const today = C.todayJst();
    const start = Date.parse(`${today.slice(0, 7)}-01T00:00:00+09:00`);
    const receipts = (await getDocs(query(collection(db, "households", hid, "receipts"), where("date", ">=", start)))).docs.map((d) => d.data());
    return C.budgetLeft(budgets, receipts, today);
  } catch { return null; }
}

// ======================= 操作 =======================
const code6 = () => Array.from({ length: 6 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");
const fref = () => doc(db, "fridges", current().id);

async function gemini(prompt, image) {
  const model = getGenerativeModel(ai, { model: AI_MODEL, generationConfig: { responseMimeType: "application/json" } });
  const res = await model.generateContent(image ? [prompt, { inlineData: { data: image, mimeType: "image/jpeg" } }] : prompt);
  return res.response.text();
}

const act = {
  async login(form) { await signInWithEmailAndPassword(auth, form.email.value.trim(), form.pw.value); },
  async createFridge(name) {
    const uid = S.user.uid, ref = doc(collection(db, "fridges")), code = code6(), now = Date.now();
    const b = writeBatch(db);
    b.set(ref, { name: name || "冷蔵庫", inviteCode: code, members: [uid], memberNames: { [uid]: myName() }, joinedAt: { [uid]: now }, createdBy: uid, createdAt: now, archived: false, staples: [], freezerCapacity: 30 });
    b.set(doc(db, "fridgeInvites", code), { fridgeId: ref.id });
    b.set(doc(db, "users", uid), { activeFridgeId: ref.id }, { merge: true });
    await b.commit();
  },
  async joinFridge(raw) {
    const uid = S.user.uid, code = String(raw || "").replace(/\s/g, "").toUpperCase();
    if (code.length !== 6) throw new Error("招待コード（6文字）を入れてください");
    const fid = (await getDoc(doc(db, "fridgeInvites", code))).data()?.fridgeId;
    if (!fid) throw new Error("招待コードが見つかりません");
    await updateDoc(doc(db, "fridges", fid), { members: arrayUnion(uid), [`memberNames.${uid}`]: myName(), [`joinedAt.${uid}`]: Date.now(), joinCode: code });
    await setDoc(doc(db, "users", uid), { activeFridgeId: fid }, { merge: true });
  },
  switchFridge: (fid) => setDoc(doc(db, "users", S.user.uid), { activeFridgeId: fid }, { merge: true }),
  add: (name, qty, storage) => setDoc(doc(itemsCol(current().id)), { ...newItem(name, storage, "manual"), qty }),
  dial: (it, steps) => updateDoc(doc(itemsCol(current().id), it.id), { expiry: C.dialStep(it.expiry, steps), manual: true }),
  async state(it, storage = it.storage, opened = it.opened) {
    const ref = doc(itemsCol(current().id), it.id);
    if (it.manual) { await updateDoc(ref, { storage, opened }); toast("手動で決めた期限はそのまま残しました"); return; }
    const base = C.todayJst();
    await updateDoc(ref, { storage, opened, baseDate: base, expiry: C.computeExpiry({ name: it.name, baseDate: base, storage, opened }).expiry });
  },
  async remaining(it, r) {
    const ref = doc(itemsCol(current().id), it.id);
    if (r <= 0) { await updateDoc(ref, { remaining: 0, status: "used", closedAt: Date.now() }); loadHistory(); }
    else await updateDoc(ref, { remaining: r });
  },
  close: (it, status) => updateDoc(doc(itemsCol(current().id), it.id), { status, closedAt: Date.now() }).then(loadHistory),
  async notifyHour(h) { await setDoc(doc(db, "users", S.user.uid), { notifyHour: h }, { merge: true }); toast(`毎日${h}時ごろにお知らせします`); },
  async merge(fromId, toId) {
    const from = (await getDocs(query(itemsCol(fromId), where("status", "==", "active")))).docs.map((d) => ({ id: d.id, ...d.data() }));
    const b = writeBatch(db), now = Date.now();
    C.mergePlan(from).forEach((it) => b.set(doc(itemsCol(toId)), it));
    from.forEach((it) => b.update(doc(itemsCol(fromId), it.id), { status: "moved", closedAt: now }));
    b.update(doc(db, "fridges", fromId), { archived: true });
    b.set(doc(db, "users", S.user.uid), { activeFridgeId: toId }, { merge: true });
    await b.commit(); toast("冷蔵庫をまとめました");
  },
  async enableNotify() {
    if (!vapidKey) throw new Error("通知の鍵がまだ設定されていません");
    if (!(await isSupported())) throw new Error("この画面では通知が使えません。Safari の共有ボタン →「ホーム画面に追加」から開いてください");
    if ((await Notification.requestPermission()) !== "granted") throw new Error("通知が許可されませんでした");
    const reg = await navigator.serviceWorker.register("firebase-messaging-sw.js");
    const token = await getToken(getMessaging(app), { vapidKey, serviceWorkerRegistration: reg });
    await setDoc(doc(db, "users", S.user.uid, "fcmTokens", token), { platform: "web", updatedAt: Date.now() });
    toast("このスマホで通知を受け取ります");
  },
  async photo(file, storage) {
    const prompt = "冷蔵庫・冷凍庫・食品棚の写真です。写っている食品を1つずつ日本語の短い一般名で挙げ、次の形のJSONだけを返してください。{\"items\":[\"牛乳\",\"卵\"]}\nルール：同じ物が複数あればその数だけ繰り返す。中身の分からない容器は「作り置き」。食品でない物は含めない。";
    const t = await gemini(prompt, await shrink(file, 1280));
    const names = (JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)).items || []).map((s) => String(s).trim()).filter(Boolean);
    const diff = C.photoDiff(names, S.items, storage);
    S.modal = { type: "photo", storage, diff, add: new Set(diff.toAdd.map((_, i) => i)), miss: new Set() };
  },
  async applyPhoto() {
    const m = S.modal, f = current(), b = writeBatch(db), now = Date.now();
    const add = m.diff.toAdd.filter((_, i) => m.add.has(i));
    add.forEach((name) => b.set(doc(itemsCol(f.id)), newItem(name, m.storage, "photo")));
    m.miss.forEach((id) => b.update(doc(itemsCol(f.id), id), { status: "used", closedAt: now }));
    await b.commit(); S.modal = null;
    toast(`追加${add.length}品・使い切り${m.miss.size}品を反映しました`);
  },
  // ---- 買い物メモ ----
  addShopping: (name, reason = "manual", note = "") =>
    setDoc(doc(col(current().id, "shopping")), { name: name.trim(), reason, note, checked: false, addedBy: S.user.uid, addedAt: Date.now(), doneAt: null }),
  async checkShopping(s, on) {
    const f = current(), b = writeBatch(db);
    b.update(doc(col(f.id, "shopping"), s.id), { checked: on, doneAt: on ? Date.now() : null });
    // 買い物中モード：チェックした物をそのまま在庫に入れる（レシートが来たら価格だけ付く）
    if (on && S.shopMode) b.set(doc(itemsCol(f.id)), newItem(s.name, C.defaultStorage(s.name), "shopping", { pendingReceipt: true }));
    await b.commit();
  },
  deleteShopping: (s) => deleteDoc(doc(col(current().id, "shopping"), s.id)),
  async clearDone() {
    const f = current(), b = writeBatch(db);
    S.shopping.filter((s) => s.checked).forEach((s) => b.delete(doc(col(f.id, "shopping"), s.id)));
    await b.commit();
  },
  staple: (name, on) => updateDoc(fref(), { staples: on ? arrayUnion(name.trim()) : arrayRemove(name) }),
  dislike: (name, on) => updateDoc(fref(), { [`prefs.${S.user.uid}.dislikes`]: on ? arrayUnion(name.trim()) : arrayRemove(name) }),
  capacity: (n) => updateDoc(fref(), { freezerCapacity: n }),
  // ---- レシピ ----
  async suggest() {
    const f = current(), today = C.todayJst();
    const [weather, budget] = await Promise.all([weatherNow(f), budgetNow()]);
    const dislikes = Object.values(f.prefs || {}).flatMap((p) => p.dislikes || []);
    const liked = [...new Set(S.meals.filter((m) => Object.values(m.again || {}).some(Boolean)).map((m) => m.title))].slice(0, 10);
    const servings = S.rq.servings || f.members.length;
    const prompt = C.buildRecipePrompt({ items: S.items, today, dislikes, conditions: S.rq.conds, servings, weather, perDay: budget?.perDay ?? null, liked, mode: S.rq.mode, dish: S.rq.dish, days: S.rq.days });
    const recipes = C.parseRecipes(await gemini(prompt));
    if (!recipes.length) throw new Error("提案を作れませんでした。もう一度試してください");
    S.recipes = recipes; S.ctx = { weather, budget, servings };
  },
  async saveRecipe(r) { await setDoc(doc(col(current().id, "recipes")), { ...r, source: "ai", savedBy: S.user.uid, savedAt: Date.now() }); toast("レシピを保存しました"); },
  async missingToShopping(recipes) {
    const names = [...new Set(recipes.flatMap((r) => C.missingIngredients(r, S.items)))]
      .filter((n) => !S.shopping.some((s) => !s.checked && C.sameFood(s.name, n)));
    const f = current(), b = writeBatch(db);
    names.forEach((name) => b.set(doc(col(f.id, "shopping")), { name, reason: "recipe", note: recipes.length === 1 ? recipes[0].title : "献立", checked: false, addedBy: S.user.uid, addedAt: Date.now(), doneAt: null }));
    await b.commit(); toast(names.length ? `買い物メモに${names.length}品を追加しました` : "足りない材料はありません");
  },
  async savePlan(recipes) {
    const today = C.todayJst();
    await setDoc(doc(col(current().id, "plans"), today), { days: recipes.map((r, i) => ({ date: C.addDays(today, i), title: r.title })), at: Date.now() });
    await act.missingToShopping(recipes);
  },
  async cooked(r, uses, photoFile) {
    const f = current(), b = writeBatch(db), now = Date.now();
    for (const [id, used] of Object.entries(uses)) {
      const it = S.items.find((i) => i.id === id); if (!it || !used) continue;
      const c = C.consume(it, used);
      b.update(doc(itemsCol(f.id), id), { remaining: c.remaining, status: c.status, closedAt: c.status === "used" ? now : null });
    }
    const photo = photoFile ? await shrink(photoFile, 320, 0.7) : null;
    b.set(doc(col(f.id, "meals")), { title: r.title, date: C.todayJst(), photo, again: {}, by: S.user.uid, at: now });
    await b.commit(); S.modal = null; loadHistory(); toast("作った料理を記録しました");
  },
  again: (m, on) => updateDoc(doc(col(current().id, "meals"), m.id), { [`again.${S.user.uid}`]: on }),
};

function shrink(file, maxSide, q = 0.85) {
  return new Promise((ok, ng) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, maxSide / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      ok(c.toDataURL("image/jpeg", q).split(",")[1]);
    };
    img.onerror = () => ng(new Error("写真を読み込めませんでした"));
    img.src = URL.createObjectURL(file);
  });
}

// ======================= 画面 =======================
function render() {
  if (S.user === undefined) { $app.innerHTML = `<div class="page center">読み込み中…</div>`; return; }
  if (S.user === null) return renderLogin();
  if (!S.me) { $app.innerHTML = `<div class="page center">読み込み中…</div>`; return; }
  if (!S.fridges.length) return renderNoFridge();
  const f = current();
  const body = { stock: stockHtml, shop: shopHtml, recipe: recipeHtml, log: logHtml }[S.tab]();
  const tab = (k, icon, label) => `<button class="tab ${S.tab === k ? "on" : ""}" data-tab="${k}"><span>${icon}</span>${label}</button>`;
  $app.innerHTML = `<div class="page">
    <div class="bar"><select id="fridge">${S.fridges.map((x) => `<option value="${x.id}" ${x.id === f.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select>
      ${S.tab === "stock" ? `<button class="icon" id="cam" title="冷蔵庫を撮る">📷</button>` : ""}<button class="icon" id="set" title="設定">⚙️</button></div>
    ${S.busy ? `<p class="muted">処理中…</p>` : ""}${body}</div>
    <nav class="tabs">${tab("stock", "🥬", "在庫")}${tab("shop", "🛒", "買い物")}${tab("recipe", "🍳", "レシピ")}${tab("log", "📒", "記録")}</nav>
    ${S.tab === "stock" ? `<button class="fab" id="add">＋</button>` : ""}${modalHtml()}${toastHtml()}
    <input type="file" id="file" accept="image/*" capture="environment" hidden>`;
  bindCommon(); ({ stock: bindStock, shop: bindShop, recipe: bindRecipe, log: bindLog })[S.tab](); bindModal();
}

function renderLogin() {
  $app.innerHTML = `<div class="page stack"><h1>食品管理</h1><p class="muted">家計簿と同じメールアドレスとパスワードでログインします。</p>
    <form id="login" class="stack"><input name="email" type="email" placeholder="メールアドレス" autocomplete="username" required>
    <input name="pw" type="password" placeholder="パスワード" autocomplete="current-password" required>
    <button ${S.busy ? "disabled" : ""}>ログイン</button></form>${S.error ? `<p class="err">${esc(S.error)}</p>` : ""}</div>`;
  document.getElementById("login").onsubmit = (e) => { e.preventDefault(); busy(() => act.login(e.target)); };
}

function renderNoFridge() {
  $app.innerHTML = `<div class="page stack"><h1>冷蔵庫を用意しましょう</h1><p class="muted">新しく作るか、もう一人から招待コードを教えてもらって参加します。</p>
    <input id="fname" placeholder="冷蔵庫の名前（例：瑞希の家）"><button id="create">新しく作る</button>
    <hr><input id="code" placeholder="招待コード（6文字）" maxlength="6"><button class="ghost" id="join">参加する</button>${toastHtml()}</div>`;
  document.getElementById("create").onclick = () => { const n = document.getElementById("fname").value.trim(); busy(() => act.createFridge(n)); };
  document.getElementById("join").onclick = () => { const c = document.getElementById("code").value; busy(() => act.joinFridge(c)); };
}

const toastHtml = () => (S.toast ? `<div class="toast">${esc(S.toast)}</div>` : "");
function expClass(it, today) { const d = C.daysLeft(it.expiry, today); return d < 0 ? "over" : d <= 2 ? "soon" : ""; }

function bindCommon() {
  const $ = (id) => document.getElementById(id);
  $("fridge").onchange = (e) => busy(() => act.switchFridge(e.target.value).then(() => { S.imported = false; }));
  $("set").onclick = () => { S.modal = { type: "settings" }; render(); };
  document.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => { S.tab = b.dataset.tab; S.modal = null; render(); }));
}

// ---- 在庫 ----
function stockHtml() {
  const f = current(), today = C.todayJst();
  const shown = S.items.filter((i) => !S.filter || i.storage === S.filter);
  const chip = (k, label) => `<button class="chip ${S.filter === k ? "on" : ""}" data-filter="${k ?? ""}">${label}</button>`;
  const fill = C.freezerFill(S.items, f.freezerCapacity || 30);
  return `<div class="chips">${chip(null, `すべて ${S.items.length}`)}${Object.entries(LABEL).map(([k, v]) => chip(k, `${v} ${S.items.filter((i) => i.storage === k).length}`)).join("")}</div>
    ${S.filter === "freezer" || fill.ratio >= 0.8 ? `<div class="card"><div class="muted">冷凍庫の埋まり具合 ${fill.count}/${f.freezerCapacity || 30}品</div>
      <div class="meter"><span style="width:${Math.min(100, Math.round(fill.ratio * 100))}%" class="${fill.ratio >= 0.9 ? "over" : fill.ratio >= 0.7 ? "soon" : ""}"></span></div></div>` : ""}
    ${shown.length ? `<div class="list">${shown.map((it) => `<div class="row" data-id="${it.id}">
      <div class="name">${esc(it.name)}<div class="meta">${LABEL[it.storage]}${it.opened ? "・開封済み" : ""}${(it.remaining ?? 1) < 1 ? `・残り${pct(it.remaining)}` : ""}${it.pendingReceipt ? "・レシート待ち" : ""}${!it.matched && !it.manual ? `・<span class="soon">目安なし</span>` : ""}${it.qty !== 1 ? `・×${it.qty}` : ""}</div></div>
      <div class="exp ${expClass(it, today)}">${md(it.expiry)}<small>${C.daysLeftLabel(it.expiry, today)}</small></div></div>`).join("")}</div>`
      : `<p class="muted">在庫はまだありません。＋で追加するか、📷で冷蔵庫を撮ってください。</p>`}`;
}
function bindStock() {
  document.querySelectorAll("[data-filter]").forEach((b) => (b.onclick = () => { S.filter = b.dataset.filter || null; render(); }));
  document.querySelectorAll(".row[data-id]").forEach((r) => (r.onclick = () => { S.modal = { type: "item", id: r.dataset.id }; render(); }));
  document.getElementById("add").onclick = () => { S.modal = { type: "add" }; render(); };
  document.getElementById("cam").onclick = () => { S.modal = { type: "camera" }; render(); };
}

// ---- 買い物メモ ----
function shopHtml() {
  const open = S.shopping.filter((s) => !s.checked), done = S.shopping.filter((s) => s.checked);
  const row = (s) => {
    const note = !s.checked ? C.stockNote(s.name, S.items) : null;
    return `<div class="row"><label class="check" style="flex:1"><input type="checkbox" data-shop="${s.id}" ${s.checked ? "checked" : ""}>
      <span>${esc(s.name)}${REASON[s.reason] ? ` <span class="badge">${REASON[s.reason]}</span>` : ""}${s.note ? `<div class="meta">${esc(s.note)}</div>` : ""}
      ${note ? `<div class="meta soon">${note}</div>` : ""}</span></label>
      <button class="icon" data-del="${s.id}" title="消す">×</button></div>`;
  };
  return `<div class="card stack"><div class="btns"><input id="sname" placeholder="買う物を追加"><button id="sadd" style="flex:0 0 auto">追加</button></div>
      <p class="muted" id="snote"></p>
      <label class="check"><input type="checkbox" id="mode" ${S.shopMode ? "checked" : ""}><b>買い物中モード</b></label>
      <p class="muted">オンにすると、チェックした物がそのまま在庫に入ります（あとでレシートを撮ると価格が付きます）。</p></div>
    ${open.length ? `<div class="list">${open.map(row).join("")}</div>` : `<p class="muted">買う物はありません。</p>`}
    ${done.length ? `<h3>買った物</h3><div class="list">${done.map(row).join("")}</div><button class="ghost" id="clear">買った物を片付ける</button>` : ""}`;
}
function bindShop() {
  const $ = (id) => document.getElementById(id);
  $("sname").oninput = () => { $("snote").textContent = C.stockNote($("sname").value, S.items) || ""; };
  $("sadd").onclick = () => { const n = $("sname").value.trim(); if (n) busy(() => act.addShopping(n)); };
  $("mode").onchange = (e) => { S.shopMode = e.target.checked; render(); };
  document.querySelectorAll("[data-shop]").forEach((c) => (c.onchange = () => busy(() => act.checkShopping(S.shopping.find((s) => s.id === c.dataset.shop), c.checked))));
  document.querySelectorAll("[data-del]").forEach((b) => (b.onclick = () => busy(() => act.deleteShopping(S.shopping.find((s) => s.id === b.dataset.del)))));
  $("clear")?.addEventListener("click", () => busy(() => act.clearDone()));
}

// ---- レシピ ----
function recipeHtml() {
  const f = current(), q = S.rq;
  const mode = (k, label) => `<button class="chip ${q.mode === k ? "on" : ""}" data-mode="${k}">${label}</button>`;
  const ctx = S.ctx ? [S.ctx.weather ? { cold: "寒い日向け", hot: "暑い日向け", rain: "雨の日向け" }[S.ctx.weather] : "", S.ctx.budget ? `食費の残り 1日${S.ctx.budget.perDay}円` : "", `${S.ctx.servings}人分`].filter(Boolean).join("・") : "";
  return `<div class="chips">${mode("useup", "使い切り")}${mode("dish", "作りたい料理")}${mode("week", "1週間の献立")}</div>
    <div class="card stack">
      ${q.mode === "dish" ? `<input id="dish" placeholder="料理名（例：肉じゃが）" value="${esc(q.dish)}">` : ""}
      ${q.mode === "week" ? `<div class="btns"><span class="muted">日数</span><select id="days">${[3, 5, 7].map((d) => `<option ${q.days === d ? "selected" : ""}>${d}</option>`).join("")}</select></div>` : ""}
      <div class="chips">${CONDS.map((c) => `<button class="chip ${q.conds.includes(c) ? "on" : ""}" data-cond="${c}">${c}</button>`).join("")}</div>
      <div class="btns"><span class="muted">人数</span><input id="servings" type="number" min="1" max="10" value="${q.servings || f.members.length}"></div>
      <button id="go" ${S.busy || (q.mode === "dish" && !q.dish.trim()) ? "disabled" : ""}>${q.mode === "dish" ? "材料と作り方を出す" : "提案してもらう"}</button>
      <p class="muted">期限の近い物を優先し、天気・食費の残り・2人の好みも考えて提案します。</p></div>
    ${ctx ? `<p class="muted">${esc(ctx)}</p>` : ""}
    ${(S.recipes || []).map((r, i) => {
      const miss = C.missingIngredients(r, S.items);
      return `<div class="card stack recipe"><b>${q.mode === "week" ? `${md(C.addDays(C.todayJst(), i))}　` : ""}${esc(r.title)}</b>
        <div class="muted">${r.minutes ? `${r.minutes}分・` : ""}${r.servings || ""}人分${miss.length ? `・足りない物：${miss.map(esc).join("、")}` : "・在庫だけで作れます"}</div>
        <details><summary>材料と手順</summary><ul>${(r.ingredients || []).map((g) => `<li>${esc(g.name)} ${esc(g.amount)}</li>`).join("")}</ul>
        <ol>${(r.steps || []).map((s) => `<li>${esc(s)}</li>`).join("")}</ol></details>
        <div class="btns"><button data-cook="${i}">作った</button>${miss.length ? `<button class="ghost" data-miss="${i}">足りない物を買い物メモへ</button>` : ""}<button class="ghost" data-save="${i}">保存</button></div></div>`;
    }).join("")}
    ${q.mode === "week" && S.recipes?.length ? `<button id="plan">この献立にして、足りない物を買い物メモへ</button>` : ""}`;
}
function bindRecipe() {
  const $ = (id) => document.getElementById(id), q = S.rq;
  document.querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => { q.mode = b.dataset.mode; S.recipes = null; render(); }));
  document.querySelectorAll("[data-cond]").forEach((b) => (b.onclick = () => { const c = b.dataset.cond; q.conds = q.conds.includes(c) ? q.conds.filter((x) => x !== c) : [...q.conds, c]; render(); }));
  $("servings").onchange = (e) => { q.servings = Math.max(1, +e.target.value || 1); };
  $("dish")?.addEventListener("input", (e) => { q.dish = e.target.value; $("go").disabled = !q.dish.trim(); });
  $("days")?.addEventListener("change", (e) => { q.days = +e.target.value; });
  $("go").onclick = () => busy(() => act.suggest());
  document.querySelectorAll("[data-cook]").forEach((b) => (b.onclick = () => { S.modal = { type: "cook", recipe: S.recipes[+b.dataset.cook], uses: {} }; render(); }));
  document.querySelectorAll("[data-miss]").forEach((b) => (b.onclick = () => busy(() => act.missingToShopping([S.recipes[+b.dataset.miss]]))));
  document.querySelectorAll("[data-save]").forEach((b) => (b.onclick = () => busy(() => act.saveRecipe(S.recipes[+b.dataset.save]))));
  $("plan")?.addEventListener("click", () => busy(() => act.savePlan(S.recipes)));
}

// ---- 記録（料理・ロス削減レポート） ----
function logHtml() {
  const f = current(), ym = C.todayJst().slice(0, 7), r = C.lossReport(S.history, ym);
  const members = f.memberNames || {};
  return `<div class="card stack"><b>今月のロス削減レポート</b>
      <div class="report"><div><big>${Math.round(r.usedRate * 100)}%</big><small>使い切れた割合</small></div>
      <div><big>${r.discardedYen.toLocaleString()}円</big><small>捨てた金額</small></div>
      <div><big>${r.used}／${r.discarded}</big><small>使い切り／捨てた</small></div></div>
      <div class="muted">先月：使い切り${Math.round(r.prev.usedRate * 100)}%・捨てた${r.prev.discardedYen.toLocaleString()}円
      ${r.prev.used + r.prev.discarded ? `（${r.usedRate >= r.prev.usedRate ? "改善しています 👍" : "先月より下がっています"}）` : ""}</div></div>
    <h3>作った料理</h3>
    ${S.meals.length ? S.meals.map((m) => `<div class="card meal">${m.photo ? `<img src="data:image/jpeg;base64,${m.photo}" alt="">` : ""}
      <div style="flex:1"><b>${esc(m.title)}</b><div class="muted">${md(m.date)}・${Object.entries(m.again || {}).filter(([, v]) => v).map(([u]) => esc(members[u] || "")).join("・") || "まだ評価なし"}</div>
      <label class="check"><input type="checkbox" data-again="${m.id}" ${m.again?.[S.user.uid] ? "checked" : ""}>また作りたい</label></div></div>`).join("")
      : `<p class="muted">レシピの「作った」を押すとここに残ります。</p>`}`;
}
function bindLog() {
  document.querySelectorAll("[data-again]").forEach((c) => (c.onchange = () => busy(() => act.again(S.meals.find((m) => m.id === c.dataset.again), c.checked))));
}

// ---- ダイアログ ----
function modalHtml() {
  const m = S.modal;
  if (!m) return "";
  const today = C.todayJst(), f = current();
  let body = "";
  if (m.type === "item") {
    const it = S.items.find((i) => i.id === m.id);
    if (!it) { S.modal = null; return ""; }
    const guide = C.expiryGuide(it.name, it.expiry, today);
    body = `<h2>${esc(it.name)}</h2>
      <div class="dial" id="dial"><button data-step="-1">◀</button><div><div class="date ${expClass(it, today)}">${md(it.expiry)}</div>
      <div class="hint">（${C.daysLeftLabel(it.expiry, today)}）↔ 左右になぞると1日ずつ</div></div><button data-step="1">▶</button></div>
      ${guide ? `<p class="guide">${esc(guide)}</p>` : ""}
      ${it.manual ? `<p class="muted">期限は手動で調整済みです</p>` : ""}
      <div><div class="muted">残量</div><div class="chips">${[0, 0.25, 0.5, 0.75, 1].map((r) => `<button class="chip ${Math.abs((it.remaining ?? 1) - r) < 0.01 ? "on" : ""}" data-rem="${r}">${r === 0 ? "なし" : pct(r)}</button>`).join("")}</div></div>
      <div class="btns">${it.storage === "freezer" ? `<button class="ghost" data-state="fridge">解凍した</button>` : `<button class="ghost" data-state="freezer">冷凍した</button>`}
      ${!it.opened ? `<button class="ghost" data-open="1">開封した</button>` : ""}${it.storage === "pantry" ? `<button class="ghost" data-state="fridge">冷蔵へ</button>` : ""}</div>
      <div class="btns"><button data-close="used">使い切った</button><button class="ghost" data-close="discarded">捨てた</button></div>
      <button class="ghost" data-tobuy>買い物メモに入れる</button>`;
  } else if (m.type === "add") {
    const name = m.name || "", storage = m.storage || (name ? C.defaultStorage(name) : "fridge");
    const e = name ? C.computeExpiry({ name, baseDate: today, storage, opened: false }) : null;
    body = `<h2>食品を追加</h2><input id="aname" placeholder="品名" value="${esc(name)}"><input id="aqty" type="number" step="0.5" min="0.5" value="${m.qty ?? 1}">
      <div class="chips">${Object.entries(LABEL).map(([k, v]) => `<button class="chip ${storage === k ? "on" : ""}" data-astore="${k}">${v}</button>`).join("")}</div>
      <p class="muted" id="ahint">${e ? `期限：${md(e.expiry)}（${e.matched ? "目安" : "目安なし・あとで調整"}）` : ""}</p>
      <div class="btns"><button id="adone" ${name.trim() ? "" : "disabled"}>追加</button><button class="ghost" data-x>やめる</button></div>`;
  } else if (m.type === "camera") {
    body = `<h2>どこを撮りますか？</h2><div class="btns">${Object.entries(LABEL).map(([k, v]) => `<button data-shoot="${k}">${v}</button>`).join("")}</div>
      <p class="muted">写っている食品を読み取り、在庫と見比べて「追加しますか？」「使い切りましたか？」を確認します。</p>`;
  } else if (m.type === "photo") {
    body = `<h2>${LABEL[m.storage]}の写真の結果</h2>
      ${m.diff.toAdd.length ? `<b>追加しますか？</b>${m.diff.toAdd.map((n, i) => `<label class="check"><input type="checkbox" data-padd="${i}" ${m.add.has(i) ? "checked" : ""}>${esc(n)}</label>`).join("")}` : ""}
      ${m.diff.missing.length ? `<b>使い切りましたか？（写っていない物）</b>${m.diff.missing.map((it) => `<label class="check"><input type="checkbox" data-pmiss="${it.id}" ${m.miss.has(it.id) ? "checked" : ""}>${esc(it.name)}</label>`).join("")}` : ""}
      ${m.diff.matched.length ? `<p class="muted">在庫と一致：${m.diff.matched.map((i) => esc(i.name)).join("、")}</p>` : ""}
      <div class="btns"><button id="papply">まとめて反映</button><button class="ghost" data-x>やめる</button></div>`;
  } else if (m.type === "cook") {
    const used = (m.recipe.ingredients || []).map((g) => g.name).map((n) => S.items.find((i) => C.sameFood(i.name, n))).filter(Boolean);
    const uniq = [...new Map(used.map((i) => [i.id, i])).values()];
    const opt = (id, v, label) => `<button class="chip ${m.uses[id] === v ? "on" : ""}" data-use="${id}" data-v="${v}">${label}</button>`;
    body = `<h2>「${esc(m.recipe.title)}」を作った</h2><p class="muted">使った分だけ在庫を減らします。</p>
      ${uniq.map((i) => `<div><b>${esc(i.name)}</b> <span class="muted">残り${pct(i.remaining)}</span><div class="chips">${opt(i.id, 0, "使ってない")}${opt(i.id, 0.25, "少し")}${opt(i.id, 0.5, "半分")}${opt(i.id, 1, "全部")}</div></div>`).join("") || `<p class="muted">在庫と一致する材料はありませんでした。</p>`}
      <label class="muted">料理の写真（任意）<input type="file" id="mealphoto" accept="image/*"></label>
      <div class="btns"><button id="cooked">記録する</button><button class="ghost" data-x>やめる</button></div>`;
  } else if (m.type === "settings") {
    const others = S.fridges.filter((x) => x.id !== f.id);
    const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
    const mine = f.prefs?.[S.user.uid]?.dislikes || [];
    const tags = (list, attr) => list.map((n) => `<button class="chip on" data-${attr}="${esc(n)}">${esc(n)} ×</button>`).join("") || `<span class="muted">なし</span>`;
    body = `<h2>設定</h2><div class="card stack"><b>${esc(f.name)}</b><div>招待コード：<b>${esc(f.inviteCode)}</b></div>
      <div class="muted">メンバー：${Object.values(f.memberNames || {}).map(esc).join("、")}</div></div>
      <div class="card stack"><b>常備品（切れたら自動で買い物メモへ）</b><div class="chips">${tags(f.staples || [], "unstaple")}</div>
        <div class="btns"><input id="staple" placeholder="例：卵"><button id="addstaple" style="flex:0 0 auto">追加</button></div></div>
      <div class="card stack"><b>自分の苦手な食材（レシピに使わない）</b><div class="chips">${tags(mine, "undislike")}</div>
        <div class="btns"><input id="dislike" placeholder="例：パクチー"><button id="adddislike" style="flex:0 0 auto">追加</button></div></div>
      <div class="card stack"><b>冷凍庫の大きさ</b><div class="btns"><input id="cap" type="number" min="5" value="${f.freezerCapacity || 30}"><span class="muted">品くらい入る</span><button id="savecap" style="flex:0 0 auto">保存</button></div></div>
      <div class="card stack"><b>期限のお知らせ</b><div class="btns"><select id="hour">${Array.from({ length: 24 }, (_, h) => `<option ${h === S.me.notifyHour ? "selected" : ""} value="${h}">${h}時</option>`).join("")}</select><button id="savehour">保存</button></div>
      ${standalone ? `<button class="ghost" id="notify">このスマホで通知を受け取る</button>` : `<p class="muted">iPhone で通知を受け取るには、Safari の共有ボタン →「ホーム画面に追加」で追加して、そこから開いてください。</p>`}
      <p class="muted">Web版の通知は数分〜30分ほど遅れることがあります。</p></div>
      <div class="card stack"><input id="nname" placeholder="新しい冷蔵庫の名前"><button class="ghost" id="ncreate">冷蔵庫を作る</button>
      <input id="ncode" placeholder="招待コードで参加" maxlength="6"><button class="ghost" id="njoin">参加する</button></div>
      ${others.length ? `<div class="card stack"><b>冷蔵庫をまとめる（同棲したとき）</b><p class="muted">「${esc(f.name)}」の在庫を移して、この冷蔵庫は閉じます。同じ品目があっても両方残します。</p>
      ${others.map((o) => `<button class="ghost" data-merge="${o.id}">→「${esc(o.name)}」へ移す</button>`).join("")}</div>` : ""}
      <div class="btns"><button class="ghost" id="logout">ログアウト</button><button data-x>閉じる</button></div>`;
  }
  return `<div class="sheet-bg" id="bg"><div class="sheet stack">${body}</div></div>`;
}

function bindModal() {
  const m = S.modal;
  if (!m) return;
  const $ = (id) => document.getElementById(id);
  const close = () => { S.modal = null; render(); };
  $("bg").onclick = (e) => { if (e.target.id === "bg") close(); };
  document.querySelectorAll("[data-x]").forEach((b) => (b.onclick = close));
  const it = m.type === "item" ? S.items.find((i) => i.id === m.id) : null;
  if (it) {
    document.querySelectorAll("[data-step]").forEach((b) => (b.onclick = () => busy(() => act.dial(it, +b.dataset.step))));
    let x0 = null, acc = 0;
    const dial = $("dial");
    dial.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; acc = 0; }, { passive: true });
    dial.addEventListener("touchmove", (e) => { if (x0 !== null) acc = e.touches[0].clientX - x0; }, { passive: true });
    dial.addEventListener("touchend", () => { const steps = Math.trunc(acc / 40); x0 = null; if (steps) busy(() => act.dial(it, steps)); });
    document.querySelectorAll("[data-state]").forEach((b) => (b.onclick = () => busy(() => act.state(it, b.dataset.state))));
    document.querySelectorAll("[data-open]").forEach((b) => (b.onclick = () => busy(() => act.state(it, it.storage, true))));
    document.querySelectorAll("[data-rem]").forEach((b) => (b.onclick = () => { if (+b.dataset.rem <= 0) S.modal = null; busy(() => act.remaining(it, +b.dataset.rem)); }));
    document.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => { S.modal = null; busy(() => act.close(it, b.dataset.close)); }));
    document.querySelector("[data-tobuy]").onclick = () => busy(() => act.addShopping(it.name).then(() => toast("買い物メモに入れました")));
  }
  if (m.type === "add") {
    const name = $("aname"), qty = $("aqty");
    name.focus();
    name.oninput = () => {
      m.name = name.value;
      const n = m.name.trim(), st = m.storage || (n ? C.defaultStorage(n) : "fridge");
      document.querySelectorAll("[data-astore]").forEach((b) => b.classList.toggle("on", b.dataset.astore === st));
      const e = n ? C.computeExpiry({ name: n, baseDate: C.todayJst(), storage: st, opened: false }) : null;
      $("ahint").textContent = e ? `期限：${md(e.expiry)}（${e.matched ? "目安" : "目安なし・あとで調整"}）` : "";
      $("adone").disabled = !n;
    };
    qty.oninput = () => { m.qty = +qty.value || 1; };
    document.querySelectorAll("[data-astore]").forEach((b) => (b.onclick = () => { m.storage = b.dataset.astore; m.qty = +qty.value || 1; render(); }));
    $("adone").onclick = () => { const n = m.name.trim(), q = m.qty ?? 1, s = m.storage || C.defaultStorage(n); S.modal = null; busy(() => act.add(n, q, s)); };
  }
  if (m.type === "camera") {
    document.querySelectorAll("[data-shoot]").forEach((b) => (b.onclick = () => {
      const file = $("file"), storage = b.dataset.shoot;
      file.onchange = () => { const fl = file.files[0]; S.modal = null; if (fl) busy(() => act.photo(fl, storage)); };
      file.click();
    }));
  }
  if (m.type === "photo") {
    document.querySelectorAll("[data-padd]").forEach((c) => (c.onchange = () => { const i = +c.dataset.padd; c.checked ? m.add.add(i) : m.add.delete(i); }));
    document.querySelectorAll("[data-pmiss]").forEach((c) => (c.onchange = () => { const id = c.dataset.pmiss; c.checked ? m.miss.add(id) : m.miss.delete(id); }));
    $("papply").onclick = () => busy(() => act.applyPhoto());
  }
  if (m.type === "cook") {
    document.querySelectorAll("[data-use]").forEach((b) => (b.onclick = () => { m.uses[b.dataset.use] = +b.dataset.v; render(); }));
    $("cooked").onclick = () => busy(() => act.cooked(m.recipe, m.uses, $("mealphoto").files[0]));
  }
  if (m.type === "settings") {
    $("savehour").onclick = () => busy(() => act.notifyHour(+$("hour").value));
    $("notify")?.addEventListener("click", () => busy(() => act.enableNotify()));
    $("addstaple").onclick = () => { const n = $("staple").value.trim(); if (n) busy(() => act.staple(n, true)); };
    $("adddislike").onclick = () => { const n = $("dislike").value.trim(); if (n) busy(() => act.dislike(n, true)); };
    document.querySelectorAll("[data-unstaple]").forEach((b) => (b.onclick = () => busy(() => act.staple(b.dataset.unstaple, false))));
    document.querySelectorAll("[data-undislike]").forEach((b) => (b.onclick = () => busy(() => act.dislike(b.dataset.undislike, false))));
    $("savecap").onclick = () => busy(() => act.capacity(Math.max(5, +$("cap").value || 30)));
    $("ncreate").onclick = () => { const n = $("nname").value.trim(); if (n) { S.modal = null; busy(() => act.createFridge(n)); } };
    $("njoin").onclick = () => { const c = $("ncode").value; S.modal = null; busy(() => act.joinFridge(c)); };
    document.querySelectorAll("[data-merge]").forEach((b) => (b.onclick = () => {
      const to = S.fridges.find((x) => x.id === b.dataset.merge);
      if (confirm(`「${current().name}」の在庫をすべて「${to.name}」に移します。よろしいですか？`)) { S.modal = null; busy(() => act.merge(current().id, to.id)); }
    }));
    $("logout").onclick = () => { S.modal = null; signOut(auth); };
  }
}

// 通知から開いたとき（?fid=）はその冷蔵庫の使い切りレシピを開く
const qfid = new URLSearchParams(location.search).get("fid");
if (qfid) { S.tab = "recipe"; onAuthStateChanged(auth, (u) => { if (u) act.switchFridge(qfid).catch(() => {}); }); }
render();
