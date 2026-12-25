// データの出し入れ。Firebase に触るのはこのファイルだけ。画面は S を読み、act を呼ぶ
import { initializeApp } from "./vendor/firebase/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from "./vendor/firebase/firebase-auth.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, doc, collection, query, where, onSnapshot, getDoc, getDocs,
  setDoc, updateDoc, deleteDoc, writeBatch, runTransaction, arrayUnion, arrayRemove, FieldPath,
} from "./vendor/firebase/firebase-firestore.js";
import { CustomProvider, initializeAppCheck, ReCaptchaEnterpriseProvider } from "./vendor/firebase/firebase-app-check.js";
import { getAI, getGenerativeModel, GoogleAIBackend } from "./vendor/firebase/firebase-ai.js";
import { getMessaging, getToken, isSupported } from "./vendor/firebase/firebase-messaging.js";
import { firebaseConfig, recaptchaSiteKey, vapidKey } from "./config.js";
import * as C from "./core.js";
import * as D from "./core3.js";
import { DISH_KINDS } from "./pictures.js";

C.initShelf(await (await fetch("shelf_life.json")).json());
// Android アプリの中だけにある端末機能。こちらから頼むのは postMessage、答えは onmessage で届く
const port = window.FoodStockApp ?? null, DO = ["login", "logout", "keepScreenOn", "night", "notifyHour", "stock", "calendar", "askCalendar", "openSettings"];
export const native = port && Object.fromEntries(DO.map((k) => [k, (...a) => port.postMessage(JSON.stringify([k, ...a]))]));
let askedCal = false;
/** 端末カレンダー。ok=見ている、ask=許可がまだ、off=断られている、none=状態を返さない前の版のアプリで、押しても予定が無かった */
const calendar = (titles = [], state) => ({ titles, state: state ?? (titles.length ? "ok" : askedCal ? "none" : "ask") });
if (port) {
  port.onmessage = (e) => { const [k, ...v] = JSON.parse(e.data); if (k === "calendar") { S.cal = calendar(...v); emit(); } if (k === "appCheck") answer?.(...v); if (k === "insets") { const r = document.documentElement.style; r.setProperty("--sat", `${v[0]}px`); r.setProperty("--sab", `${v[1]}px`); } };
  native.calendar();
}
const app = initializeApp(firebaseConfig);

// AI の利用確認（App Check）。Web 版は reCAPTCHA、Android アプリは端末の確認を使い、だめなら reCAPTCHA にする。
// SDK は reCAPTCHA が読み込めない間（圏外で開いたときなど）いつまでも待ち、データの同期まで止まる。時間を切り、次に聞かれたら読み込み直す
const within = (p, ms) => Promise.race([p, new Promise((_, ng) => setTimeout(() => ng(new Error("App Check の答えが返ってきません")), ms))]);
const robot = recaptchaSiteKey ? new ReCaptchaEnterpriseProvider(recaptchaSiteKey) : null;
const webProof = async () => { if (!robot) throw new Error("App Check が使えません"); if (!window.grecaptcha?.enterprise) robot.initialize(app); return within(robot.getToken(), 10000); };
let answer; // 端末からの答えを受け取る所
const appProof = () => within(new Promise((ok, ng) => { answer = (token, until) => (token ? ok({ token, expireTimeMillis: until }) : ng(new Error("端末の App Check が使えません"))); port.postMessage('["appCheck"]'); }), 10000);
export const proof = () => (port ? appProof().catch((e) => { console.warn(e); return webProof(); }) : webProof());
if (port || robot) initializeAppCheck(app, { provider: new CustomProvider({ getToken: proof }), isTokenAutoRefreshEnabled: !port });
const auth = getAuth(app);
const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
const ai = getAI(app, { backend: new GoogleAIBackend() });
// 無料枠のあるモデルを新しい順に試す（1つが終わっても使い続けられるように）
const AI_MODELS = ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"];
const HOME = { lat: 35.64, lon: 139.5 }; // 稲城

const memo = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 保存できない環境では覚えない */ } } };

export const S = {
  user: undefined, me: null, fridges: null, items: [], closed: [], shopping: [], meals: [], recipes: [], plans: [], dinners: {},
  toast: null, busy: "", theme: memo.get("theme", "auto"), shopMode: memo.get("shopMode", false), sug: null, ready: {},
  rq: { conds: [], dish: "", days: 7 }, cal: calendar(),
};
const listeners = new Set();
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
let queued = false;
export function emit() { if (!queued) { queued = true; queueMicrotask(() => { queued = false; listeners.forEach((f) => f()); }); } }

export const current = () => S.fridges?.find((f) => f.id === S.me?.activeFridgeId) || S.fridges?.[0] || null;
export const today = () => C.todayJst();
const col = (name, fid = current().id) => collection(db, "fridges", fid, name);
const ref = (name, id, fid) => doc(col(name, fid), id);
const fref = () => doc(db, "fridges", current().id);
const uid = () => S.user.uid;
const rows = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() }));
export const members = () => current()?.members || [];
export const nameOf = (id) => current()?.memberNames?.[id] || "メンバー";

let toastTimer;
/** 画面の下に短く出す。undo を渡すと「元に戻す」が付く */
export function say(msg, undo) {
  clearTimeout(toastTimer); S.toast = { msg, undo, at: Date.now() }; emit();
  toastTimer = setTimeout(() => { S.toast = null; emit(); }, undo ? 7000 : 3500);
}
export const hush = () => { clearTimeout(toastTimer); S.toast = null; emit(); };
const text = (e) => {
  const m = String(e?.message || e), st = e?.customErrorData?.status;
  if (!navigator.onLine) return "インターネットにつながっていません。つながる所でもう一度試してください";
  if (st === 429 || /quota|RESOURCE_EXHAUSTED/i.test(m)) return "AIの今日の無料分を使い切りました。明日また使えます";
  if (/app[- ]?check|attestation/i.test(m)) return "AIの利用確認（App Check）に失敗しました。時間をおいて試してください";
  if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(m)) return "メールアドレスかパスワードが違います";
  if (/permission|insufficient/i.test(m)) return "この冷蔵庫を変更する権限がありません。招待コードで参加し直してください";
  return /[ぁ-んァ-ン一-龥]/.test(m) ? m : `うまくいきませんでした（${m.slice(0, 80)}）`;
};
/** 書き込み。圏外では終わらないので待たない（手元にはすぐ反映され、つながったら送られる） */
const send = (p) => { p.catch((e) => { console.warn(e); say(text(e)); }); };
/** 時間のかかる処理。終わるまで label を出す */
export async function run(label, fn) {
  if (S.busy) return undefined;
  S.busy = label; emit();
  try { return await fn(); } catch (e) { console.warn(e); say(text(e)); return undefined; } finally { S.busy = ""; emit(); }
}

// ======================= 購読 =======================
const subs = {};
const sub = (name, fn) => { subs[name]?.(); subs[name] = fn?.(); };
const watch = (name, q, fn) => sub(name, () => onSnapshot(q, (s) => { S.ready[name] = true; fn(s); emit(); }, (e) => { console.warn(name, e); if (e.code === "permission-denied") say(text(e)); }));
const ROOM = ["items", "closed", "shopping", "meals", "recipes", "plans", "dinners"];
// 終わった食品と料理の記録は直近だけ読む（無料枠は1日5万件、家計簿と共用）。古い月は開いたときに足す
const RECENT = 120 * 864e5;
let past = 0;
function watchPast() {
  const byAt = (a, b) => (b.at || 0) - (a.at || 0);
  watch("closed", query(col("items"), where("closedAt", ">=", past)), (s) => { S.closed = rows(s); autoMemo(); });
  watch("meals", query(col("meals"), where("at", ">=", past)), (s) => { S.meals = rows(s).sort(byAt); });
}
let watching = null, imported = false, added = false;

onAuthStateChanged(auth, (u) => {
  ["me", "fridges", ...ROOM].forEach((n) => sub(n)); watching = null; imported = added = false;
  Object.assign(S, { user: u, me: null, fridges: null, items: [], closed: [], shopping: [], meals: [], recipes: [], plans: [], dinners: {}, ready: {} });
  if (u) {
    watch("me", doc(db, "users", u.uid), (s) => { S.me = { name: u.displayName, notifyHour: 18, ...s.data(), uid: u.uid }; native?.notifyHour(S.me.notifyHour); enter(); });
    watch("fridges", query(collection(db, "fridges"), where("members", "array-contains", u.uid)), (s) => { S.fridges = rows(s).filter((f) => !f.archived).sort((a, b) => a.name.localeCompare(b.name, "ja")); enter(); });
  }
  emit();
});

/** 開く冷蔵庫が決まったら中身を読み始める */
function enter() {
  if (!S.me || !S.fridges) return;
  const f = current();
  if (f?.id !== watching) {
    watching = f?.id; imported = added = false; ROOM.forEach((n) => { sub(n); delete S.ready[n]; });
    Object.assign(S, { items: [], closed: [], shopping: [], meals: [], recipes: [], plans: [], dinners: {}, sug: null });
    if (!f) return;
    const byAt = (k) => (a, b) => (b[k] || 0) - (a[k] || 0);
    watch("items", query(col("items"), where("status", "==", "active")), (s) => { S.items = rows(s).sort((a, b) => a.expiry.localeCompare(b.expiry)); S.sug ??= savedSuggest(); native?.stock(f.name, S.items.map(({ name, expiry, reserve }) => ({ name, expiry, reserve: !!reserve }))); autoMemo(); });
    watch("shopping", col("shopping"), (s) => { S.shopping = rows(s).sort((a, b) => (a.addedAt || 0) - (b.addedAt || 0)); autoMemo(); });
    past = Date.now() - RECENT; watchPast();
    watch("recipes", col("recipes"), (s) => { S.recipes = rows(s).sort(byAt("savedAt")); });
    watch("plans", query(col("plans"), where("at", ">=", Date.now() - 30 * 864e5)), (s) => { S.plans = rows(s).sort(byAt("at")); });
    watch("dinners", query(col("dinners"), where("date", ">=", C.addDays(today(), -1))), (s) => { S.dinners = Object.fromEntries(rows(s).map((d) => [d.id, d])); });
  }
  importReceipts();
}

// ======================= 自動で入れる物 =======================
const memoRow = (name, reason = "manual", note = "", kind = D.isDaily(name) ? "daily" : "food") => ({ name: name.trim(), reason, note, kind, checked: false, addedBy: uid(), addedAt: Date.now(), doneAt: null });
const autoId = (name) => `auto-${encodeURIComponent(C.canon(name)).replace(/%/g, "").slice(0, 60)}`; // 2人が同時に開いても1つになる
const md = (ymd) => `${+ymd.slice(5, 7)}/${+ymd.slice(8, 10)}`;

/** 常備品・そろそろ切れる物・日用品を、冷蔵庫を開いたときに1回だけ買い物メモへ */
async function autoMemo() {
  const f = current();
  if (added || !f || !["items", "closed", "shopping"].every((n) => S.ready[n])) return;
  added = true;
  const t = today(), skip = (n) => D.isSnoozed(f.snooze, n, t), list = [];
  C.stapleMissing(f.staples || [], S.items, S.shopping).forEach((name) => list.push([name, "staple", ""]));
  C.forecast([...S.closed, ...S.items].filter((i) => i.status !== "moved" && !i.reserve), S.items, S.shopping, t).forEach((p) => list.push([p.name, "forecast", ""]));
  (await dailySoon(f, t)).forEach((p) => list.push([p.name, "daily", `前に買ったのは${md(p.last)}`]));
  const seen = new Set(), pick = list.filter(([n]) => !skip(n) && !seen.has(C.canon(n)) && seen.add(C.canon(n)));
  if (!pick.length || current()?.id !== f.id) return;
  const b = writeBatch(db); pick.forEach(([n, r, note]) => b.set(ref("shopping", autoId(n), f.id), memoRow(n, r, note, r === "daily" ? "daily" : "food"))); send(b.commit());
  say(pick.length === 1 ? `「${pick[0][0]}」を買い物メモに書きました` : `「${pick[0][0]}」など${pick.length}品を買い物メモに書きました`);
}
async function dailySoon(f, t) {
  const hid = S.me.householdId, key = `daily-${f.id}`;
  if (!hid || memo.get(key) === t) return []; // 1日1回
  try {
    const s = await getDocs(query(collection(db, "households", hid, "receipts"), where("date", ">=", Date.now() - 180 * 864e5)));
    memo.set(key, t); return D.dailyForecast(rows(s), { shopping: S.shopping, snooze: f.snooze, today: t });
  } catch (e) { console.warn("日用品", e); return []; }
}

/** 家計簿のレシートの食費を在庫へ。買い物で先に入れた物には値段だけ付ける */
async function importReceipts() {
  const f = current(), hid = S.me?.householdId, since = f?.joinedAt?.[S.me.uid];
  if (imported || !f || !hid || !since) return;
  imported = true;
  try {
    // 前に見た日の2週間前から（圏外で撮って遅れて届いた分のため）。使い始める前のレシートは入れない
    const key = `receipts-${f.id}`, now = Date.now(), from = Math.max(since, memo.get(key, 0) - 14 * 864e5);
    const [rs, marks] = await Promise.all([getDocs(query(collection(db, "households", hid, "receipts"), where("createdAt", ">=", from))), getDocs(query(col("receiptImports", f.id), where("importedAt", ">=", from)))]);
    const done = new Set(marks.docs.map((d) => d.id)); let n = 0, priced = 0;
    for (const r of rows(rs)) {
      if (r.createdBy !== S.me.uid || done.has(r.id) || typeof r.date !== "number") continue;
      const pending = rows(await getDocs(query(col("items", f.id), where("pendingReceipt", "==", true)))).filter((x) => x.status === "active");
      const { matched, rest } = C.matchReceipt((r.items || []).filter((i) => i.category === "FOOD" && Number(i.price) > 0), pending);
      const list = C.receiptToItems({ ...r, items: rest, createdBy: S.me.uid }, { now: Date.now() }).map((i) => { const { expiry, matched: m } = D.expiryOf({ ...i, learn: f.learn }); return { ...i, expiry, matched: m, remaining: 1, pendingReceipt: false }; });
      const ok = await runTransaction(db, async (t) => {
        const mark = ref("receiptImports", r.id, f.id);
        if ((await t.get(mark)).exists()) return false;
        t.set(mark, { importedAt: Date.now(), by: S.me.uid }); list.forEach((i) => t.set(doc(col("items", f.id)), i));
        matched.forEach(({ line, item }) => t.update(ref("items", item.id, f.id), { price: Number(line.price), receiptId: r.id, pendingReceipt: false }));
        return true;
      });
      if (ok) { n += list.length; priced += matched.length; }
    }
    if (!rs.metadata.fromCache && !marks.metadata.fromCache) memo.set(key, now);
    if (n || priced) say(`レシートから${n}品を入れました${priced ? `（${priced}品は値段だけ）` : ""}`);
  } catch (e) { console.warn("レシートの取り込み", e); }
}

// ======================= AI・外の情報 =======================
async function gemini(prompt, images = []) {
  let last;
  for (const model of AI_MODELS) {
    try {
      const m = getGenerativeModel(ai, { model, generationConfig: { responseMimeType: "application/json" } });
      return (await m.generateContent([prompt, ...images.map((data) => ({ inlineData: { data, mimeType: "image/jpeg" } }))])).response.text();
    } catch (e) {
      last = e; const st = e?.customErrorData?.status;
      if (!navigator.onLine || !([400, 404, 429, 500, 503].includes(st) || /not found|unsupported|overloaded|quota/i.test(e?.message))) break;
    }
  }
  throw last;
}
async function weather(f) {
  try {
    const { lat, lon } = f.location || HOME;
    const j = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max,precipitation_sum&timezone=Asia%2FTokyo&forecast_days=1`)).json();
    return C.weatherTag(j.daily?.temperature_2m_max?.[0], j.daily?.precipitation_sum?.[0]);
  } catch { return null; }
}
async function budget() {
  const hid = S.me?.householdId; if (!hid) return null;
  try {
    const t = today(), start = Date.parse(`${t.slice(0, 7)}-01T00:00:00+09:00`);
    const [b, r] = await Promise.all([getDocs(collection(db, "households", hid, "budgets")), getDocs(query(collection(db, "households", hid, "receipts"), where("date", ">=", start)))]);
    return C.budgetLeft(b.docs.map((d) => ({ month: d.id, ...d.data() })), r.docs.map((d) => d.data()), t)?.perDay ?? null;
  } catch { return null; }
}
/** 今日の人数：夕飯の答え ＋（アプリなら）端末カレンダーの出張・来客 */
export function dinner(date = today()) {
  const ans = { ...S.dinners[date]?.ans }, plan = date === today() ? S.cal.titles : [];
  if (ans[S.user?.uid] === undefined && plan.some((s) => /出張/.test(s))) ans[S.user.uid] = "skip";
  const c = D.dinnerCount(members(), ans), guest = plan.some((s) => /来客|お客/.test(s)) ? 2 : 0;
  return { ans, ...c, guest, servings: c.servings + guest };
}
export function shrink(file, side, q = 0.85) {
  return new Promise((ok, ng) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, side / Math.max(img.width, img.height)), c = document.createElement("canvas");
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); ok(c.toDataURL("image/jpeg", q).split(",")[1]);
    };
    img.onerror = () => ng(new Error("写真を読み込めませんでした。別の写真で試してください")); img.src = url;
  });
}

// ======================= 在庫の1品 =======================
export function newItem({ name, storage, source = "manual", printed = null, qty = 1, reserve = false, ...extra }) {
  const st = reserve ? "pantry" : storage || C.defaultStorage(name), base = today();
  const { expiry, matched } = D.expiryOf({ name, baseDate: base, storage: st, printed, learn: current().learn });
  const r = reserve ? { reserve: true, ...(({ kind, per }) => ({ reserveKind: kind, per }))(D.reserveGuess(name)) } : {};
  return { name: name.trim(), storage: st, qty, unit: "", expiry, baseDate: base, opened: false, manual: false, matched, source, receiptId: null, price: null, status: "active", addedBy: uid(), addedAt: Date.now(), closedAt: null, remaining: 1, pendingReceipt: false, ...(printed ? { printed: true } : {}), ...r, ...extra };
}
const learnFrom = (it, expiry) => { // ダイヤルで決めた日数を次の目安に生かす
  if (it.printed || it.reserve) return;
  const key = D.learnKey(it.name, it.storage, it.opened), v = D.learnAdd(current().learn, key, C.daysLeft(expiry, it.baseDate));
  if (v) send(updateDoc(fref(), new FieldPath("learn", key), v));
};
const back = (it, keys) => Object.fromEntries(keys.map((k) => [k, it[k] ?? null]));
const code6 = () => Array.from({ length: 6 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");
const savedSuggest = () => { const s = memo.get("suggest"); return s && s.fid === current()?.id && s.date === today() ? s : null; };

export const act = {
  // ---- 入る・冷蔵庫 ----
  async login(email, pw) { await signInWithEmailAndPassword(auth, email.trim(), pw); native?.login(email.trim(), pw); },
  logout() { native?.logout(); return signOut(auth); },
  async createFridge(name) {
    const r = doc(collection(db, "fridges")), code = code6(), now = Date.now(), b = writeBatch(db), me = S.me?.name || S.user.displayName || "メンバー";
    b.set(r, { name: name.trim() || "冷蔵庫", inviteCode: code, members: [uid()], memberNames: { [uid()]: me }, joinedAt: { [uid()]: now }, createdBy: uid(), createdAt: now, archived: false, staples: [], freezerCapacity: 30 });
    b.set(doc(db, "fridgeInvites", code), { fridgeId: r.id }); b.set(doc(db, "users", uid()), { activeFridgeId: r.id }, { merge: true }); await b.commit();
  },
  async joinFridge(raw) {
    const code = String(raw || "").normalize("NFKC").replace(/\s/g, "").toUpperCase();
    if (code.length !== 6) throw new Error("招待コード（6文字）を入れてください");
    const fid = (await getDoc(doc(db, "fridgeInvites", code))).data()?.fridgeId;
    if (!fid) throw new Error("この招待コードは見つかりません。1文字ずつ確かめてください");
    await updateDoc(doc(db, "fridges", fid), { members: arrayUnion(uid()), [`memberNames.${uid()}`]: S.me?.name || S.user.displayName || "メンバー", [`joinedAt.${uid()}`]: Date.now(), joinCode: code });
    await setDoc(doc(db, "users", uid()), { activeFridgeId: fid }, { merge: true });
  },
  switchFridge(fid) { send(setDoc(doc(db, "users", uid()), { activeFridgeId: fid }, { merge: true })); },
  fridge(patch) { send(updateDoc(fref(), patch)); },
  tag(field, name, on) { send(updateDoc(fref(), { [field]: on ? arrayUnion(name.trim()) : arrayRemove(name) })); },
  dislike(name, on) { act.tag(`prefs.${uid()}.dislikes`, name, on); },
  notifyHour(h) { send(setDoc(doc(db, "users", uid()), { notifyHour: h }, { merge: true })); say(`期限のお知らせを毎日${h}時ごろにしました`); },
  async merge(toId) {
    const from = current(), list = rows(await getDocs(query(col("items"), where("status", "==", "active")))), b = writeBatch(db), now = Date.now();
    C.mergePlan(list).forEach((it) => b.set(doc(col("items", toId)), it)); list.forEach((it) => b.update(ref("items", it.id), { status: "moved", closedAt: now }));
    b.update(doc(db, "fridges", from.id), { archived: true }); b.set(doc(db, "users", uid()), { activeFridgeId: toId }, { merge: true }); await b.commit(); say("冷蔵庫をまとめました");
  },
  async enableNotify() {
    if (!vapidKey) throw new Error("iPhoneへのお知らせは準備中です（通知の鍵がまだ入っていません）");
    if (!(await isSupported())) throw new Error("Safariの共有ボタンから「ホーム画面に追加」し、そのアイコンから開くと受け取れます");
    if ((await Notification.requestPermission()) !== "granted") throw new Error("通知が許可されませんでした。スマホの設定から許可できます");
    const reg = await navigator.serviceWorker.register("firebase-messaging-sw.js"), token = await getToken(getMessaging(app), { vapidKey, serviceWorkerRegistration: reg });
    await setDoc(doc(db, "users", uid(), "fcmTokens", token), { platform: "web", updatedAt: Date.now() }); say("このスマホでお知らせを受け取ります");
  },
  askCalendar() { askedCal = true; native.askCalendar(); },
  theme(v) { S.theme = v; memo.set("theme", v); emit(); },

  /** 記録をさかのぼる：古い月を開いたときだけ、その前の月の頭から読む */
  lookBack(ym) { const [y, m] = ym.split("-").map(Number), from = Date.UTC(y, m - 2, 1) - 9 * 36e5; if (from < past) { past = from; watchPast(); } },

  // ---- 在庫 ----
  add(list) {
    const b = writeBatch(db), ids = list.map((x) => { const r = doc(col("items")), { id, ...it } = x; b.set(r, it.addedAt ? it : newItem(it)); return r.id; }); send(b.commit());
    say(list.length === 1 ? `${list[0].name}を入れました` : `${list.length}品を入れました`, () => { const u = writeBatch(db); ids.forEach((id) => u.delete(ref("items", id))); send(u.commit()); });
  },
  /** ダイヤルの完了。期限を決め、次からの目安にも使う */
  setExpiry(it, expiry) { if (expiry === it.expiry) return; send(updateDoc(ref("items", it.id), { expiry, manual: true })); learnFrom(it, expiry); },
  patch(it, p) { send(updateDoc(ref("items", it.id), p)); },
  /** 置き場所を変える：その日を起点に期限を計算し直す */
  move(it, storage) {
    const base = today(), { expiry } = D.expiryOf({ name: it.name, baseDate: base, storage, opened: it.opened, learn: current().learn });
    act.patch(it, { storage, baseDate: base, expiry, manual: false });
    say(storage === "freezer" ? `${it.name}を冷凍室へ。${D.leftLabel(expiry, base)}` : `${it.name}を${storage === "fridge" ? "冷蔵室" : "常温の棚"}へ`, () => act.patch(it, back(it, ["storage", "baseDate", "expiry", "manual"])));
  },
  /** 開封：期限は短くなることはあっても延びない */
  open(it, on) {
    const base = today(), limit = D.expiryOf({ name: it.name, baseDate: base, storage: it.storage, opened: true, learn: current().learn }).expiry;
    act.patch(it, on ? { opened: true, openedAt: base, closedExpiry: it.expiry, baseDate: base, expiry: limit < it.expiry ? limit : it.expiry } : { opened: false, openedAt: null, expiry: it.closedExpiry || it.expiry });
  },
  remaining(it, r) { act.patch(it, { remaining: r }); },
  close(it, status) {
    act.patch(it, { status, closedAt: Date.now(), ...(status === "used" ? { remaining: 0 } : {}) });
    say(status === "used" ? `${it.name}を使い切りました` : `${it.name}を捨てました`, () => act.patch(it, { status: "active", closedAt: null, remaining: it.remaining ?? 1 }));
  },
  /** 備蓄を1つ使う。同じ物を買い物メモへ */
  useReserve(it) {
    const left = (it.qty ?? 1) - 1; act.patch(it, left > 0 ? { qty: left } : { status: "used", closedAt: Date.now() });
    const had = S.shopping.some((s) => !s.checked && C.canon(s.name) === C.canon(it.name)); if (!had) send(setDoc(ref("shopping", autoId(it.name)), memoRow(it.name, "reserve")));
    say(`${it.name}を1つ使いました。買い物メモに足しました`, () => { act.patch(it, { qty: it.qty ?? 1, status: "active", closedAt: null }); if (!had) send(deleteDoc(ref("shopping", autoId(it.name)))); });
  },

  // ---- 買い物 ----
  memo(names, reason = "manual", note = "") {
    const list = [...new Set(names.map((n) => n.trim()).filter(Boolean))].filter((n) => !S.shopping.some((s) => !s.checked && C.canon(s.name) === C.canon(n)));
    if (!list.length) return say(names.length ? "もうメモに書いてあります" : "足りない物はありません");
    const b = writeBatch(db), refs = list.map((n) => { const r = doc(col("shopping")); b.set(r, memoRow(n, reason, note)); return r; }); send(b.commit());
    say(list.length === 1 ? `買い物メモに「${list[0]}」を書きました` : `買い物メモに${list.length}品を書きました`, () => { const u = writeBatch(db); refs.forEach((r) => u.delete(r)); send(u.commit()); });
  },
  check(s, on) { send(updateDoc(ref("shopping", s.id), { checked: on, doneAt: on ? Date.now() : null })); if (on && !S.shopMode) act.shopMode(true); },
  shopMode(on) { S.shopMode = on; memo.set("shopMode", on); emit(); },
  rename(s, name) { if (name.trim()) send(updateDoc(ref("shopping", s.id), { name: name.trim(), kind: D.isDaily(name) ? "daily" : "food" })); },
  /** 消す。自動で書いた物は7日間は書かない */
  erase(s) {
    const auto = ["staple", "forecast", "daily"].includes(s.reason), { id, ...row } = s; send(deleteDoc(ref("shopping", id)));
    if (auto) send(updateDoc(fref(), new FieldPath("snooze", C.canon(s.name)), C.addDays(today(), 7)));
    say(auto ? `${s.name}を消しました。1週間は自動で書きません` : `${s.name}を消しました`, () => { send(setDoc(ref("shopping", id), row)); if (auto) send(updateDoc(fref(), new FieldPath("snooze", C.canon(s.name)), "")); });
  },
  /** 買い物を終える：食品は在庫へ、日用品は消すだけ */
  finish() {
    act.shopMode(false);
    const r = D.finishShopping(S.shopping, S.items); if (!r.remove.length) return;
    const b = writeBatch(db), gone = S.shopping.filter((s) => r.remove.includes(s.id));
    const ids = r.toStock.map((s) => { const d = doc(col("items")); b.set(d, newItem({ name: s.name, source: "shopping", pendingReceipt: true, reserve: s.reason === "reserve" })); return d.id; });
    r.remove.forEach((id) => b.delete(ref("shopping", id))); send(b.commit());
    say([r.toStock.length ? `${r.toStock.length}品を冷蔵庫に入れました` : "", r.daily.length ? `日用品${r.daily.length}品をメモから消しました` : ""].filter(Boolean).join("。") || "メモを片付けました", () => {
      const u = writeBatch(db); ids.forEach((id) => u.delete(ref("items", id))); gone.forEach(({ id, ...row }) => u.set(ref("shopping", id), row)); send(u.commit());
    });
  },

  // ---- レシピ ----
  conds(c) { S.rq.conds = S.rq.conds.includes(c) ? S.rq.conds.filter((x) => x !== c) : [...S.rq.conds, c]; emit(); },
  context() {
    const f = current();
    return { items: S.items, today: today(), dislikes: Object.values(f.prefs || {}).flatMap((p) => p.dislikes || []), conditions: S.rq.conds, pantry: f.pantry || [], tools: f.tools || [], kinds: DISH_KINDS,
      liked: [...new Set(S.meals.filter((m) => Object.values(m.again || {}).some(Boolean)).map((m) => m.title))].slice(0, 10) };
  },
  /** mode: useup（3案）| dish（1件）| week（献立） */
  async suggest(mode) {
    const f = current(), [w, b] = await Promise.all([weather(f), budget()]), servings = Math.max(1, S.rq.servings || dinner().servings || members().length);
    const perDay = Array.from({ length: S.rq.days }, (_, i) => { const date = C.addDays(today(), i); return { date, servings: dinner(date).servings }; }), days = perDay.filter((d) => d.servings > 0);
    if (mode === "week" && !days.length) throw new Error("この期間は夕飯を食べる人がいません");
    const list = D.parseRecipeList(await gemini(D.recipePrompt({ ...act.context(), mode, dish: S.rq.dish.trim(), servings, weather: w, budget: b, perDay })));
    if (!list.length) throw new Error("料理を考えられませんでした。もう一度試してください");
    S.sug = { mode, fid: f.id, date: today(), servings, list: mode === "week" ? list.slice(0, days.length).map((r, i) => ({ ...r, date: days[i].date, servings: days[i].servings })) : list.map((r) => ({ ...r, servings: r.servings || servings })) };
    memo.set("suggest", S.sug); emit(); return S.sug;
  },
  /** スクショ・写真からレシピを読む */
  async readRecipe(files) {
    const images = await Promise.all([...files].slice(0, 4).map((f) => shrink(f, 1600))), [r] = D.parseRecipeList(await gemini(D.recipeImagePrompt(DISH_KINDS), images));
    if (!r) throw new Error("レシピを読み取れませんでした。材料と手順が写った画像で試してください");
    return { ...r, source: "photo" };
  },
  saveRecipe(r) {
    const { id, date, ...rest } = r, d = doc(col("recipes")); send(setDoc(d, { ...rest, source: r.source || "ai", savedBy: uid(), savedAt: Date.now() })); say("レシピ帳に入れました", () => send(deleteDoc(d)));
  },
  dropRecipe(r) { const { id, ...row } = r; send(deleteDoc(ref("recipes", id))); say("レシピ帳から消しました", () => send(setDoc(ref("recipes", id), row))); },
  missing(list) { act.memo([...new Set(list.flatMap((r) => D.missingFor(r, S.items, current().pantry || [])))], "recipe", list.length === 1 ? `${list[0].title}に使う` : "献立に使う"); },
  savePlan(list) {
    const t = today(); send(setDoc(ref("plans", t), { days: list.map(({ date, title, servings, ...r }) => ({ date, title, servings, recipe: { title, servings, ...r } })), at: Date.now() })); S.sug = null; memo.set("suggest", null); emit(); act.missing(list);
  },
  /** 作った：使った分だけ減らし、写真といっしょに記録する */
  async cooked(r, uses, photo) {
    const b = writeBatch(db), now = Date.now(), was = [];
    for (const [id, used] of Object.entries(uses)) { const it = S.items.find((i) => i.id === id); if (!it || !used) continue; was.push(it); const c = C.consume(it, used); b.update(ref("items", id), { remaining: c.remaining, status: c.status, closedAt: c.status === "used" ? now : null }); }
    const m = doc(col("meals")); b.set(m, { title: r.title, kind: r.kind || "", date: today(), photo: photo ? await shrink(photo, 480, 0.72) : null, again: {}, by: uid(), at: now }); send(b.commit());
    say(`「${r.title}」を記録しました`, () => { const u = writeBatch(db); u.delete(m); was.forEach((it) => u.update(ref("items", it.id), { remaining: it.remaining ?? 1, status: "active", closedAt: null })); send(u.commit()); });
    return true;
  },
  again(m, on) { send(updateDoc(ref("meals", m.id), { [`again.${uid()}`]: on })); },
  dropMeal(m) { const { id, ...row } = m; send(deleteDoc(ref("meals", id))); say("記録を消しました", () => send(setDoc(ref("meals", id), row))); },
  dinner(date, id, v) { send(setDoc(ref("dinners", date), { date, ans: { [id]: v }, at: Date.now() }, { merge: true })); },

  // ---- 写真から ----
  async readDates(file) { const r = D.parseDated(await gemini(D.datePrompt(), [await shrink(file, 1920, 0.88)]), today()); if (!r.length) throw new Error("食品を読み取れませんでした。印字が写るように近づいて撮ってください"); return r; },
  async readFridge(file, storage) {
    const t = await gemini('冷蔵庫・冷凍庫・食品棚の写真です。写っている食品を1つずつ日本語の短い一般名で挙げ、次の形のJSONだけを返してください。{"items":["牛乳","卵"]}\nルール：同じ物が複数あればその数だけ繰り返す。中身の分からない容器は「作り置き」。食品でない物は含めない。', [await shrink(file, 1280)]);
    let names = []; try { names = JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)).items || []; } catch { throw new Error("写真を読み取れませんでした。もう一度撮ってください"); }
    return D.photoMatch(names.map((s) => String(s).trim()).filter(Boolean), S.items.filter((i) => !i.reserve), storage);
  },
  usedUp(list) { const b = writeBatch(db), now = Date.now(); list.forEach((it) => b.update(ref("items", it.id), { status: "used", remaining: 0, closedAt: now })); send(b.commit()); },
};

// 通知から開いたとき（?fid=）はその冷蔵庫を開く
const fid = new URLSearchParams(location.search).get("fid");
if (fid) onAuthStateChanged(auth, (u) => { if (u) act.switchFridge(fid); });
export { C, D };
