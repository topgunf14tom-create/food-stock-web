// 部品：食品の絵・料理の絵・アイコン・板・ダイヤル
import { html, useEffect, useRef, useState } from "../vendor/htm-preact.js";
import { S, act, C, D, today, emit, native } from "../store.js";
import { foodPic, dishPic } from "../pictures.js";
import { R, close, open } from "./route.js";

// ---- 昼夜 ----
const dark = matchMedia("(prefers-color-scheme: dark)");
dark.addEventListener?.("change", emit);
export const isNight = () => (S.theme === "auto" ? dark.matches : S.theme === "night");

/** 画面の上端（アプリでは時計や電波の下）。送っているあいだは帯を敷いて中身と重ねない。時計の色も下にある物に合わせる */
let was = "";
export function topEdge() {
  const rolled = scrollY > 6; document.documentElement.classList.toggle("rolled", rolled);
  if (!native) return;
  const night = isNight(), dark = night || (!rolled && !R.stack.length && !!document.querySelector(".page .hero, .netoff")), k = `${night}${dark}`;
  if (k !== was) { was = k; native.night(night, dark); }
}

// ---- アイコン（線画） ----
const I = {
  stock: '<path d="M7 2.5H21Q23 2.5 23 4.5V23.5Q23 25.5 21 25.5H7Q5 25.5 5 23.5V4.5Q5 2.5 7 2.5Z" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M5 11H23M9.2 6V8M9.2 14.5V18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  shop: '<path d="M3 11.5H25L22.5 24Q22.2 25.5 20.5 25.5H7.5Q5.8 25.5 5.5 24Z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><path d="M8 11 12 3.5M20 11 16 3.5M10.5 16V21M14 16V21M17.5 16V21" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  recipe: '<path d="M5 12.5H23V21Q23 25 19 25H9Q5 25 5 21Z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><path d="M1.8 14.5H5M23 14.5H26.2M4 9H24M14 9V5.5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  log: '<rect x="4" y="2.8" width="20" height="22.5" rx="2" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M8 7H20V17H8Z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 21.3H16" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  plus: '<path d="M14 5V23M5 14H23" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>', minus: '<path d="M5 14H23" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>',
  back: '<path d="M17.5 5 8.5 14 17.5 23" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>', down: '<path d="M6 10.5 14 18.5 22 10.5" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>',
  set: '<path d="M4.5 8H15M22 8H23.500M4.500 20H8M15 20H23.500" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="18.500" cy="8" r="3.100" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="11.500" cy="20" r="3.100" fill="none" stroke="currentColor" stroke-width="2.4"/>',
  close: '<path d="M7 7 21 21M21 7 7 21" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>',
  ice: '<path d="M14 3.500V24.500M4.900 8.800 23.100 19.200M23.100 8.800 4.900 19.200M11 4.800 14 7.900 17 4.800M11 23.200 14 20.100 17 23.200M4.400 12.700 8.600 11.600 7.500 7.400M23.600 15.300 19.400 16.400 20.500 20.600M23.600 12.700 19.400 11.600 20.500 7.400M4.400 15.300 8.600 16.400 7.500 20.600" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round"/>',
  memo: '<path d="M6 4H22V19L17.500 24H6Z" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/><path d="M17.500 24V19H22M10 9.500H18M10 14H15.500" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  plate: '<circle cx="14" cy="14" r="10.500" fill="none" stroke="currentColor" stroke-width="2.1"/><path d="M9.200 14.500 12.700 18 18.800 10.500" fill="none" stroke="currentColor" stroke-width="2.500" stroke-linecap="round" stroke-linejoin="round"/>',
  bin: '<path d="M7 9H21L19.700 24H8.300ZM4.500 9H23.500M11 9V5H17V9M12 13.500V19.500M16 13.500V19.500" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  camera: '<path d="M4 8.500H8.500L10.500 5.500H17.500L19.500 8.500H24Q25 8.500 25 9.500V22Q25 23 24 23H4Q3 23 3 22V9.500Q3 8.500 4 8.500Z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><circle cx="14" cy="15.300" r="4.600" fill="none" stroke="currentColor" stroke-width="2.200"/>',
  date: '<rect x="4" y="5.500" width="20" height="18.500" rx="2" fill="none" stroke="currentColor" stroke-width="2.200"/><path d="M4 11.500H24M9 3V7.500M19 3V7.500M9 17.500 12.300 20.500 18.500 14.500" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>',
  play: '<path d="M8 5.500 22 14 8 22.500Z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>', clock: '<circle cx="14" cy="15" r="9.500" fill="none" stroke="currentColor" stroke-width="2.300"/><path d="M14 9.500V15L17.800 17.200M11 3H17" fill="none" stroke="currentColor" stroke-width="2.300" stroke-linecap="round" stroke-linejoin="round"/>',
  book: '<path d="M14 7Q10 4.500 4 5V22Q10 21.500 14 24Q18 21.500 24 22V5Q18 4.500 14 7ZM14 7V24" fill="none" stroke="currentColor" stroke-width="2.100" stroke-linejoin="round"/>', video: '<rect x="3" y="6" width="22" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="2.200"/><path d="M12 10.500 17.500 14 12 17.500Z" fill="currentColor"/>',
  pen: '<path d="M5 23 6.700 16.300 18.500 4.500 23.500 9.500 11.700 21.300Z" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linejoin="round"/>',
};
export const Icon = ({ n, s = 28 }) => html`<svg width=${s} height=${s} viewBox="0 0 28 28" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: I[n] }} />`;

// ---- 食品の絵 ----
// 名前を書く所：[中心x, 中心y, 幅, 高さ, 傾き]（絵を100×100とみなす）
const LABEL = { box: [50, 82, 45, 11, 0], boxp: [50, 82, 45, 11, 0], bottle: [50, 66.5, 28, 26, 0], bag: [47.5, 62.6, 36, 19, 1.5] };
const split = (s, n) => (s.length <= n ? [s] : [s.slice(0, Math.ceil(s.length / 2)), s.slice(Math.ceil(s.length / 2), n * 2)]);
export function Food({ name, w }) {
  const p = foodPic(name), size = w ?? p.size, l = p.taped && LABEL[p.kind];
  const lines = l ? split(String(name).normalize("NFKC").replace(/\s.*$/, ""), l[3] > 14 ? 4 : 99) : [], fs = l && Math.min((l[3] / lines.length) * 0.82, l[2] / Math.max(...lines.map((t) => t.length), 2) * 0.96);
  return html`<span class="pic" style=${`--w:${size}`}><img src=${`img/f/${p.kind}.webp`} alt="" decoding="async" />${l && html`<svg viewBox="0 0 100 100" aria-hidden="true"><g transform=${`rotate(${l[4]} ${l[0]} ${l[1]})`} font-family="Klee One, sans-serif" font-weight="600" font-size=${fs} fill="#22262B" text-anchor="middle">${lines.map((t, i) => html`<text x=${l[0]} y=${l[1] + (i - (lines.length - 1) / 2) * fs * 1.1 + fs * 0.36}>${t}</text>`)}</g></svg>`}</span>`;
}

// ---- 料理の絵 ----
const myPhoto = (title) => S.meals.find((m) => m.photo && C.normalizeName(m.title) === C.normalizeName(title))?.photo;
/** 自分たちの写真 → 種類の見本 → 材料を並べた絵 の順。見本のときは onSample を見せる */
export function dishView(r) {
  const own = r.photo || myPhoto(r.title); if (own) return { own: true, src: `data:image/jpeg;base64,${own}` };
  const k = dishPic(r.title, r.kind); return k ? { src: `img/d/${k}.webp` } : { table: true };
}
export function Dish({ r, big }) {
  const v = dishView(r);
  if (v.src) return html`<img src=${v.src} alt=${`${r.title}のできあがり${v.own ? "" : "の見本"}`} decoding="async" />`;
  const foods = (r.ingredients || []).map((g) => g.name).filter((n) => !foodPic(n).taped).slice(0, 3);
  return html`<span class="table">${foods.map((n) => html`<${Food} name=${n} w=${big ? 132 : 70} />`)}</span>`;
}
export const Shot = ({ r }) => html`<span class="shot"><${Dish} r=${r} /></span>`;

/** 決定の Enter か。日本語の変換を決める Enter は数えない（iPhone では isComposing が false のまま keyCode 229 で届く） */
export const enter = (e) => e.key === "Enter" && !e.isComposing && e.keyCode !== 229;

// ---- 帯・板 ----
export function Lamp() {
  const night = isNight();
  return html`<button class="lamp" aria-label=${night ? "昼の表示にする" : "夜の表示にする"} onClick=${() => act.theme(night ? "day" : "night")}><img src=${`img/p/lamp${night ? 1 : 0}.webp`} alt="" />${night ? "昼にする" : "夜にする"}</button>`;
}
export const Tools = () => html`<${Lamp} /><button class="ico" aria-label="設定" onClick=${() => open("settings")}><${Icon} n="set" s=${27} /></button>`;
export const Head = ({ title, children, cls = "" }) => html`<header class=${`head ${cls}`}>${children || html`<h1 class="ttl grow">${title}</h1>`}<${Tools} /></header>`;
/** 全画面の板 */
export function Full({ title, children, cls = "", right }) {
  return html`<section class=${`full ${cls}`} aria-label=${title}><header class="head back"><button class="ico" aria-label="戻る" onClick=${() => close()}><${Icon} n="back" /></button><h1 class=${`ttl grow ${title.length > 11 ? "long" : ""}`}>${title}</h1>${right}</header>${children}</section>`;
}
/** 下から出る板 */
export function Sheet({ title, children, cls = "", done = "閉じる", onDone, head }) {
  return html`<div class="scrim" onClick=${() => (onDone || close)()} /><section class=${`sheet ${cls}`} role="dialog" aria-label=${title}>${head || html`<div class="bar"><h2 class="grow">${title}</h2><button class="done" onClick=${() => (onDone || close)()}>${done}</button></div>`}<div class="in">${children}</div></section>`;
}
/** 写真を選ぶ・撮るボタン。同じ写真をもう一度選んでも動くように、選んだら空に戻す */
export function Pick({ onPick, multiple, capture, cls = "cta", children }) {
  const el = useRef();
  return html`<button class=${`pickb ${cls}`} onClick=${() => el.current.click()}>${children}</button><input ref=${el} type="file" accept="image/*" hidden multiple=${multiple} capture=${capture ? "environment" : undefined} onChange=${(e) => { const f = [...e.target.files]; e.target.value = ""; if (f.length) onPick(multiple ? f : f[0]); }} />`;
}
export const Chips = ({ list, on, pick, label }) => html`<div class="chips" role="group" aria-label=${label}>${list.map((x) => { const [v, t] = Array.isArray(x) ? x : [x, x]; return html`<button class="chip" aria-pressed=${String(!!on(v))} onClick=${() => pick(v)}>${t}</button>`; })}</div>`;
export const Seg = ({ list, value, pick, label }) => html`<div class="seg" role="group" aria-label=${label}>${list.map(([v, t]) => html`<button aria-pressed=${String(v === value)} onClick=${() => pick(v)}>${t}</button>`)}</div>`;
export const Step = ({ value, set, min = 0, max = 999, by = 1, unit = "" }) => html`<span class="step"><button aria-label="減らす" disabled=${value <= min} onClick=${() => set(Math.max(min, value - by))}><${Icon} n="minus" s=${20} /></button><span>${value}${unit}</span><button aria-label="増やす" disabled=${value >= max} onClick=${() => set(Math.min(max, value + by))}><${Icon} n="plus" s=${20} /></button></span>`;
export const md = (ymd) => `${+ymd.slice(5, 7)}/${+ymd.slice(8, 10)}`;
export const wd = (ymd) => "日月火水木金土"[new Date(`${ymd}T00:00:00Z`).getUTCDay()];
export const tone = (expiry) => { const d = C.daysLeft(expiry, today()); return d < 1 ? "red" : d <= 2 ? "warm" : "calm"; };
export const PLACE = { fridge: "冷蔵", freezer: "冷凍", pantry: "常温" };

// ---- 期限のダイヤル ----
/** value / onChange は YYYY-MM-DD。指に合わせて回り、1日ごとに止まる */
export function Dial({ value, onChange }) {
  const t = today(), [turn, setTurn] = useState(0), drag = useRef(null), last = useRef(value); last.current = value;
  const step = (n) => { onChange(C.addDays(last.current, n)); navigator.vibrate?.(8); };
  const down = (e) => { if (e.target.closest("button, input")) return; drag.current = { x: e.clientX, v: value, n: 0 }; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const move = (e) => { const g = drag.current; if (!g) return; const f = -(e.clientX - g.x) / 46, n = Math.round(f); setTurn(f - n); if (n !== g.n) { g.n = n; onChange(C.addDays(g.v, n)); navigator.vibrate?.(8); } };
  const up = () => { drag.current = null; setTurn(0); };
  const off = C.daysLeft(value, t), ticks = Array.from({ length: 15 }, (_, i) => i - 7);
  return html`<div class="dial" onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${up}><div class="plate" />
    <svg width="390" height="196" viewBox="0 0 390 196" aria-hidden="true">${ticks.map((k) => {
      const d = C.addDays(value, k), a = k - turn, mid = k === 0, near = Math.abs(a) < 4.2, c = mid ? "var(--ink)" : "var(--calm)";
      return html`<g key=${d} transform=${`rotate(${a * 14.5} 195 222)`}>${(!mid || turn !== 0) && html`<rect x="193.5" y="36" width="3" height="10" rx="1.5" fill=${c} />`}${near && html`<text x="195" y="73" text-anchor="middle" font-weight="700" font-size=${mid ? 23 : 18} fill=${c}>${+d.slice(8, 10)}</text>`}${near && off + k === 0 && html`<text x="195" y="89" text-anchor="middle" font-weight="700" font-size="12.5" fill=${c}>今日</text>`}</g>`;
    })}<path d="M183 14H207L195 34Z" fill="var(--ink)" stroke="var(--ink)" stroke-width="4" stroke-linejoin="round" /></svg>
    <div class="cap" /><div class="say"><b>${md(value)}<small>${wd(value)}</small></b><span class=${tone(value)}>${D.leftLabel(value, t)}</span></div>
    <input type="date" aria-label="日付を直接入れる" value=${value} onChange=${(e) => { if (/^\d{4}-\d\d-\d\d$/.test(e.target.value)) onChange(e.target.value); }} />
    <button class="rnd" style="left:14px" aria-label="1日早く" onClick=${() => step(-1)}><${Icon} n="minus" s=${22} /></button><button class="rnd" style="right:14px" aria-label="1日遅く" onClick=${() => step(1)}><${Icon} n="plus" s=${22} /></button></div>`;
}

// ---- ハート ----
export function Heart({ who, name, on, onClick }) {
  const night = isNight(), first = who === 0, full = first ? "#2F6FB0" : "#C93758", line = night ? ["#22568C", "#A3243F"][first ? 0 : 1] : first ? "#1F5488" : "#A8274A";
  return html`<button class="heart" aria-pressed=${String(!!on)} aria-label=${`${name}：また作りたい`} onClick=${onClick}><svg width="29" height="27" viewBox="0 0 29 27"><path d="M14.500 25C5.500 18.500 2 14 2 9 2 2.500 10.500 1 14.500 7.500 18.500 1 27 2.500 27 9 27 14 23.500 18.500 14.500 25Z" fill=${on ? full : "none"} stroke=${on ? full : line} stroke-width="1.8" /><text x="14.500" y="16.200" text-anchor="middle" font-size="12" font-weight="700" fill=${on ? "#fff" : line}>${name.slice(0, 1)}</text></svg></button>`;
}
/** 画面を消さない（買い物中・料理中） */
export function useAwake(on) {
  useEffect(() => {
    if (!on) return undefined;
    let lock = null, live = true;
    const get = () => { if (document.visibilityState === "visible") navigator.wakeLock?.request("screen").then((l) => { if (live) lock = l; else l.release(); }).catch(() => {}); };
    native?.keepScreenOn(true); get(); document.addEventListener("visibilitychange", get);
    return () => { live = false; lock?.release(); native?.keepScreenOn(false); document.removeEventListener("visibilitychange", get); };
  }, [on]);
}
