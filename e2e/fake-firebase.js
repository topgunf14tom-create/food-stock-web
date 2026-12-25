// 画面の通し確認で使う偽の Firebase（ブラウザの中だけで動く）。本物の store.js をそのまま動かすため、SDK と同じ名前の関数を用意する
const DB = (window.__db ??= new Map()), subs = new Set(), wait = [];
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const split = (p) => (p instanceof FieldPath ? p.keys : String(p).split("."));
export class FieldPath { constructor(...k) { this.keys = k; } }
const OP = Symbol("op");
export const arrayUnion = (...v) => ({ [OP]: (o) => [...new Set([...(o || []), ...v])] });
export const arrayRemove = (...v) => ({ [OP]: (o) => (o || []).filter((x) => !v.includes(x)) });
const put = (o, keys, v) => { const k = keys[0]; if (keys.length === 1) o[k] = v?.[OP] ? v[OP](o[k]) : clone(v); else { o[k] = o[k] && typeof o[k] === "object" ? o[k] : {}; put(o[k], keys.slice(1), v); } };
const merge = (o, d) => { for (const [k, v] of Object.entries(d)) if (v && typeof v === "object" && !Array.isArray(v) && !v[OP]) { o[k] = o[k] && typeof o[k] === "object" ? o[k] : {}; merge(o[k], v); } else put(o, [k], v); };
const plain = (d) => { const o = {}; for (const [k, v] of Object.entries(d)) put(o, [k], v); return o; };
let id = 0;
const withId = (r) => ({ ...r, id: r.path.split("/").pop() });
export const doc = (a, ...p) => withId({ type: "doc", path: a?.type === "col" ? `${a.path}/${p[0] ?? `new${++id}`}` : p.join("/") });
export const collection = (_, ...p) => ({ type: "col", path: p.join("/") });
export const where = (field, op, value) => ({ field, op, value });
export const query = (c, ...w) => ({ ...c, w });
const snap = (path) => { const d = DB.get(path); return { id: path.split("/").pop(), ref: withId({ path }), exists: () => d !== undefined, data: () => clone(d), get: (k) => clone(d?.[k]) }; };
const test = { "==": (a, b) => a === b, ">=": (a, b) => a != null && a >= b, "array-contains": (a, b) => (a || []).includes(b) };
const list = (q) => { const n = q.path.split("/").length + 1, docs = [...DB.keys()].filter((k) => k.startsWith(`${q.path}/`) && k.split("/").length === n && (q.w || []).every((w) => test[w.op](DB.get(k)[w.field], w.value))).sort().map(snap); return { docs, empty: !docs.length, size: docs.length }; };
const read = (r) => (r.type === "col" ? list(r) : snap(r.path));
const fire = () => setTimeout(() => subs.forEach((s) => s()), 0);
export const onSnapshot = (r, fn) => { let last; if (r.type === "col") count(r, list(r)); const s = () => { const v = read(r), k = JSON.stringify(r.type === "col" ? v.docs.map((d) => [d.id, d.data()]) : v.data() ?? null); if (k !== last) { last = k; fn(v); } }; subs.add(s); setTimeout(s, 0); return () => subs.delete(s); };
const W = {
  set: (r, d, o) => { if (o?.merge) { const t = clone(DB.get(r.path)) || {}; merge(t, d); DB.set(r.path, t); } else DB.set(r.path, plain(d)); },
  update: (r, a, ...rest) => { if (!DB.has(r.path)) throw Object.assign(new Error(`No document to update: ${r.path}`), { code: "not-found" }); const t = clone(DB.get(r.path)); if (a instanceof FieldPath || typeof a === "string") { const l = [a, ...rest]; for (let i = 0; i < l.length; i += 2) put(t, split(l[i]), l[i + 1]); } else for (const [k, v] of Object.entries(a)) put(t, split(k), v); DB.set(r.path, t); },
  delete: (r) => { DB.delete(r.path); },
};
const bad = (v, at = "") => { if (v === undefined) throw new Error(`undefined は保存できません（${at}）`); if (v && typeof v === "object" && !v[OP]) for (const [k, x] of Object.entries(v)) bad(x, `${at}.${k}`); };
const does = (k) => async (r, ...a) => { a.forEach((x) => !(x instanceof FieldPath) && bad(x, r.path)); W[k](r, ...a); (window.__log ??= []).push([k, r.path, clone(a[0] instanceof FieldPath ? { [a[0].keys.join(".")]: a[1] } : a[0])]); fire(); };
export const setDoc = does("set"), updateDoc = does("update"), deleteDoc = does("delete");
// 読んだ件数（無料枠に効く）を数えられるようにする
const count = (q, l) => { (window.__reads ??= []).push({ path: q.path, by: (q.w || []).map((w) => w.field).join(), ids: l.docs.map((d) => d.id) }); return l; };
export const getDoc = async (r) => snap(r.path), getDocs = async (q) => ({ ...count(q, list(q)), metadata: { fromCache: false } });
const many = () => { const ops = []; const add = (k) => (r, ...a) => { a.forEach((x) => bad(x, r.path)); ops.push([k, r, a]); return b; }; const b = { set: add("set"), update: add("update"), delete: add("delete"), commit: async () => { ops.forEach(([k, r, a]) => W[k](r, ...a)); (window.__log ??= []).push(["batch", ops.length, ops.map(([k, r]) => `${k} ${r.path}`)]); fire(); } }; return b; };
export const writeBatch = many;
export const runTransaction = async (_, fn) => { const b = many(); const v = await fn({ get: async (r) => snap(r.path), set: b.set, update: b.update, delete: b.delete }); await b.commit(); return v; };
export const initializeApp = () => ({}), initializeFirestore = () => ({}), persistentLocalCache = () => ({}), persistentMultipleTabManager = () => ({}), initializeAppCheck = (_, o) => (window.__appCheck = o);
export class CustomProvider { constructor(o) { this.getToken = o.getToken; } }
export class ReCaptchaEnterpriseProvider { initialize() { this.ready = true; } async getToken() { if (!this.ready) throw new Error("initialize されていません"); return { token: "recaptcha", expireTimeMillis: Date.now() + 36e5 }; } } export class GoogleAIBackend {}
let user = window.__user ?? null; const auth = {}, who = new Set();
export const getAuth = () => auth, onAuthStateChanged = (_, fn) => { who.add(fn); setTimeout(() => fn(user), 0); return () => who.delete(fn); };
const as = (u) => { user = u; who.forEach((f) => f(u)); };
export const signInWithEmailAndPassword = async (_, email, pw) => { if (pw !== "ok") throw Object.assign(new Error("Firebase: Error (auth/invalid-credential)."), { code: "auth/invalid-credential" }); as({ uid: "u1", email, displayName: "まさゆき" }); }, signOut = async () => as(null);
export const getAI = () => ({}), getGenerativeModel = (_, { model }) => ({ generateContent: async (parts) => { (window.__asked ??= []).push({ model, prompt: parts[0], images: parts.length - 1 }); await new Promise((r) => setTimeout(r, window.__slow || 30)); const t = await window.__answer(model, parts[0], parts.length - 1); return { response: { text: () => t } }; } });
export const getMessaging = () => ({}), getToken = async () => "token", isSupported = async () => true;
