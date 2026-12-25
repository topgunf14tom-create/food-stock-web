// 料理中モード：1手順ずつ大きく、タイマー、画面を消さない
import { html, useEffect, useState } from "../vendor/htm-preact.js";
import { D, emit } from "../store.js";
import { swap } from "./route.js";
import { Full, Icon, useAwake } from "./parts.js";

// タイマーは終わる時刻で持つ。手順を行き来しても、画面を開き直しても続く
const load = () => { try { return JSON.parse(localStorage.getItem("timers")) || []; } catch { return []; } };
let timers = load().filter((t) => t.end > Date.now() - 36e5);
const keep = () => { try { localStorage.setItem("timers", JSON.stringify(timers)); } catch { /* 覚えられない環境 */ } };
let audio;
/** iPhone は押した瞬間にしか音の準備ができないので、タイマーを始めるときに用意する */
const wake = () => { try { audio ??= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch { audio = null; } };
function beep() {
  navigator.vibrate?.([300, 120, 300]); if (!audio) return;
  [0, 0.22, 0.44].forEach((d) => { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + d; o.type = "triangle"; o.frequency.value = 1320; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18); o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.2); });
}
export const clock = (sec) => { const s = Math.max(0, Math.ceil(sec)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(s % 60).padStart(2, "0")}`; };

export const timerCount = () => timers.length;
const save = (l) => { timers = l; keep(); emit(); };
/** 動いているタイマー。料理中の画面を閉じても、アプリを開いていれば見えて鳴る */
export function Timers({ cls = "", note }) {
  const [, tick] = useState(0), now = Date.now();
  useEffect(() => { let n = 0; const id = setInterval(() => { if (!timers.length) return; tick((x) => x + 1); if (timers.some((t) => t.end <= Date.now()) && n++ % 8 === 0) beep(); }, 250); return () => clearInterval(id); }, []);
  return html`<div class=${`timers ${cls}`}>${timers.map((t) => { const left = (t.end - now) / 1000, over = left <= 0; return html`<div key=${t.id} class=${`timer ${over ? "ring" : ""}`} role=${over ? "alert" : undefined}><span class="grow">手順${t.step}の${t.label}</span>${over ? html`<span>できました</span>` : html`<strong>${clock(left)}</strong>`}${!over && html`<button class="mini" onClick=${() => save(timers.map((x) => (x.id === t.id ? { ...x, end: x.end + 6e4 } : x)))}>＋1分</button>`}<button class="ico" aria-label=${over ? "音を止める" : "タイマーをやめる"} onClick=${() => save(timers.filter((x) => x.id !== t.id))}><${Icon} n="close" s=${22} /></button></div>`; })}${note && timers.length > 0 && html`<p class="calm small">ほかのアプリを開いている間は鳴りません</p>`}</div>`;
}

export function Cook({ r }) {
  const [i, setI] = useState(0), [list, setList] = useState(false), steps = r.steps;
  useAwake(true);
  const start = (t) => { wake(); save([...timers, { id: Date.now(), label: t.label, step: i + 1, sec: t.sec, end: Date.now() + t.sec * 1000 }]); }, found = D.stepTimers(steps[i]);
  return html`<${Full} title=${r.title} cls="cook" right=${html`<button class="done" style="padding:0 12px" aria-pressed=${String(list)} onClick=${() => setList(!list)}>${list ? "手順" : "材料"}</button>`}>
    <div class="pips" role="img" aria-label=${`${steps.length}手順のうち${i + 1}番目`}>${steps.map((_, k) => html`<i class=${k <= i ? "on" : ""} />`)}</div>
    ${list ? html`<ul class="ing" style="flex:1;padding:8px 24px;overflow:auto">${(r.ingredients || []).map((g) => html`<li style="font-size:18px"><b>${g.name}</b><span>${g.amount}</span></li>`)}</ul>`
      : html`<div class=${`now ${steps[i].length > 60 ? "long" : ""}`} aria-live="polite"><p class="calm" style="font-size:16px">手順 ${i + 1}／${steps.length}</p><p>${steps[i]}</p>${found.length > 0 && html`<div class="chips" style="padding-top:18px">${found.map((t) => html`<button class="cta slim line" style="width:auto;padding:0 18px" onClick=${() => start(t)}><${Icon} n="clock" s=${22} />${t.label}をはかる</button>`)}</div>`}</div>`}
    <${Timers} note />
    <div class="turn"><button class="cta line" disabled=${i === 0} onClick=${() => { setI(i - 1); setList(false); }}>前へ</button>${i < steps.length - 1 ? html`<button class="cta" onClick=${() => { setI(i + 1); setList(false); }}>次へ</button>` : html`<button class="cta" onClick=${() => { save([]); swap("cooked", { r }); }}>できた</button>`}</div></${Full}>`;
}
