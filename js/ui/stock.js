// 在庫：冷蔵庫の棚・引き出し・1品の板・入れる
import { html, useState } from "../vendor/htm-preact.js";
import { S, act, current, members, run, say, today, dinner, C, D } from "../store.js";
import { foodPic } from "../pictures.js";
import { close, open, swap } from "./route.js";
import { Chips, Dial, Food, Full, Icon, Pick, PLACE, Seg, Sheet, Step, Tools, md, tone } from "./parts.js";

const chunk = (l, n) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n));
const DIM = [1, 0.9, 0.78, 0.7]; // 夜は下の棚ほど暗い
const Left = ({ it }) => { const d = C.daysLeft(it.expiry, today()), l = D.leftLabel(it.expiry, today()); return html`<span class=${`dy ${d === 0 ? "now" : d < 0 ? "past" : tone(it.expiry)}`}>${l}</span>`; };
const Name = ({ it }) => html`<span class=${`nm ${it.name.length > 6 ? "long" : ""}`}>${it.name}${it.reserve && it.qty !== 1 ? html` <span style="white-space:nowrap">×${it.qty}</span>` : ""}</span>`;

function Bay({ items, tag, first, n, night }) {
  const size = (it, i) => (first ? (i === 0 ? 162 : foodPic(it.name).size * 1.24) : foodPic(it.name).size);
  return html`<section class=${`bay ${first ? "top" : ""}`} style=${night ? `filter:brightness(${DIM[Math.min(n, 3)]})` : ""}>${tag && html`<h2 class="tag">${tag}</h2>`}
      <div class=${`foods ${first ? "first" : ""}`}>${items.map((it, i) => html`<button class="food" key=${it.id} aria-label=${`${it.name} ${D.leftLabel(it.expiry, today())}`} onClick=${() => open("item", { id: it.id })}><${Food} name=${it.name} w=${size(it, i)} /></button>`)}</div></section>
    <div class=${`rail ${first ? "first" : ""}`}>${items.map((it, i) => html`<div key=${it.id} class=${first && i === 0 ? "big" : ""}><${Name} it=${it} /><${Left} it=${it} /></div>`)}</div>`;
}
function Shelves({ groups, night, hero }) {
  let n = 0;
  return groups.filter((g) => g.items.length).flatMap((g, gi) => {
    const big = hero && gi === 0 && g.hero, head = big ? g.items.slice(0, 3) : [], rows = chunk(big ? g.items.slice(3) : g.items, 4);
    return [...(big ? [{ items: head, first: true }] : []), ...rows.map((items) => ({ items }))].map((r, i) => html`<${Bay} key=${`${gi}-${i}`} ...${r} tag=${i === 0 ? g.tag : ""} n=${n++} night=${night} />`);
  });
}

export function Stock({ night }) {
  const f = current(), t = today(), s = D.shelves(S.items, t), ready = S.ready.items, soon = (l, d) => l.filter((i) => C.daysLeft(i.expiry, t) <= d).length;
  const advice = D.freezeAdvice(S.items, Object.fromEntries(Array.from({ length: 7 }, (_, i) => { const d = C.addDays(t, i); return [d, { ans: dinner(d).ans }]; })), members(), t);
  const drawer = (name, label, list, warn) => html`<button class="drawer" onClick=${() => open("shelf", { at: name })}>${label} ${list.length}品${warn ? html`<small>${warn}</small>` : ""}</button>`;
  const urgent = s.freezer.length ? soon(s.freezer, 2) : 0, pan = soon(s.pantry, 2), res = soon(s.reserve, 30);
  return html`<header class="head frame"><button class="ttl grow" onClick=${() => open("fridges")}><span class="cut">${f.name}</span><${Icon} n="down" s=${16} /></button><${Tools} /></header>
    <main class="inner">
      ${advice.length > 0 && html`<section class="advice"><p>期限まで夕飯を食べる日がありません。冷凍すると${md(advice[0].until)}ごろまでもちます</p><div class="row">${advice.slice(0, 4).map(({ item }) => html`<button key=${item.id} aria-label=${`${item.name}を冷凍した`} onClick=${() => act.move(item, "freezer")}><${Food} name=${item.name} w=${56} /><b class="cut">${item.name}</b><span>冷凍した</span></button>`)}</div></section>`}
      ${ready && !S.items.length ? html`<section class="bay top"><p class="vacant">冷蔵庫はからっぽです。<br />下の「入れる」から食品を入れてください</p></section><div class="rail" />`
      : html`<${Shelves} hero night=${night} groups=${[{ tag: "きょう・あした", items: s.urgent, hero: true }, { tag: "1週間のうち", items: s.week }, { tag: "まだ大丈夫", items: s.later }]} />`}
      ${ready && S.items.length > 0 && !s.urgent.length && !s.week.length && !s.later.length ? html`<section class="bay"><p class="vacant">冷蔵室の食品はありません</p></section><div class="rail" />` : ""}
      <div class="drawers">${drawer("freezer", "冷凍室", s.freezer, urgent && `${urgent}品がもうすぐ`)}${drawer("pantry", "常温の棚", s.pantry, pan && `${pan}品がもうすぐ`)}${drawer("reserve", "備蓄の棚", s.reserve, res && `${res}品が入れかえ`)}</div>
    </main>`;
}

const Gauge = ({ label, have, need, unit, low = have < need }) => html`<div><div class="row"><b class="grow">${label}</b><span class="small">${have}${unit}／${need}${unit}</span></div><div class=${`gauge ${low ? "low" : ""}`}><i style=${`width:${need ? Math.min(100, (have / need) * 100) : 0}%`} /></div></div>`;
export const reserveOf = (f) => ({ people: f.reserve?.people || f.members.length, days: f.reserve?.days || 3 });
/** 引き出しの中：冷凍室・常温の棚・備蓄の棚 */
export function Shelf({ at, night }) {
  const f = current(), t = today(), list = D.shelves(S.items, t)[at], r = reserveOf(f), sum = at === "reserve" && D.reserveTotals(list, r), cap = f.freezerCapacity || 30;
  const water = sum && Math.max(0, sum.water.need - sum.water.have), food = sum && Math.max(0, sum.food.need - sum.food.have);
  return html`<${Full} title=${{ freezer: "冷凍室", pantry: "常温の棚", reserve: "備蓄の棚" }[at]} right=${html`<button class="done" onClick=${() => open("add", { storage: at === "reserve" ? "pantry" : at, reserve: at === "reserve" })}>入れる</button>`}>
    ${at === "freezer" && html`<div class="body" style="padding-bottom:14px"><${Gauge} label=${list.length >= cap * 0.9 ? "ほぼいっぱいです" : "冷凍室の埋まり具合"} have=${list.length} need=${cap} unit="品" low=${list.length >= cap * 0.9} /></div>`}
    ${sum && html`<div class="body stack" style="padding-bottom:16px"><p class="calm small">${r.people}人で${r.days}日分の目安とくらべます（水は1人1日3L、食べ物は1日3食）</p><${Gauge} label="水" ...${sum.water} unit="L" /><${Gauge} label="食べ物" ...${sum.food} unit="食" />
      ${water || food ? html`<p class="small"><b class="warm">足りない分：${[water && `水${water}L`, food && `食べ物${food}食`].filter(Boolean).join("、")}</b></p>` : html`<p class="small"><b>必要な分がそろっています</b></p>`}</div>`}
    <div class="inner" style="min-height:0;padding:0">${list.length ? html`<${Shelves} night=${night} groups=${[{ tag: "", items: list }]} />` : html`<section class="bay"><p class="vacant">${at === "reserve" ? "水・缶詰・レトルトなどを入れると、期限と足りない量が分かります" : "まだ何も入っていません"}</p></section><div class="rail" />`}</div></${Full}>`;
}

const LEVELS = [["少し", 0.25], ["半分", 0.5], ["多め", 0.75], ["満タン", 1]];
/** 1品の板：期限・残り・置き場所。日付は「完了」や背景を押して閉じるときに1回だけ保存する */
export function Item({ id, day }) {
  const it = S.items.find((i) => i.id === id), [pick, setPick] = useState(null), [edit, setEdit] = useState(false), t = today();
  if (!it) return html`<${Sheet} title="この食品はもうありません"><p class="calm" style="padding-bottom:16px">ほかのスマホで使い切りになったようです。</p></${Sheet}>`;
  const date = pick ?? it.expiry, done = () => { if (pick) act.setExpiry(it, pick); close(); }, then = (fn) => () => { if (pick && pick !== it.expiry) act.setExpiry(it, pick); fn(); close(); };
  const guide = C.expiryGuide(it.name, date, t), lv = LEVELS.reduce((b, l) => (Math.abs(l[1] - (it.remaining ?? 1)) < Math.abs(b[1] - (it.remaining ?? 1)) ? l : b))[0];
  const info = [it.reserve ? "備蓄" : PLACE[it.storage], it.opened ? `${it.openedAt ? `${+it.openedAt.slice(8, 10)}日に` : ""}開封` : "", it.printed ? "印字の期限" : it.manual ? "自分で決めた期限" : it.matched ? "目安の期限" : "目安がない食品。日付を決めてください", it.pendingReceipt ? "レシート待ち" : ""].filter(Boolean).join("。");
  const Act = ({ n, t: label, go, on }) => html`<button class=${`act ${on ? "on" : ""}`} onClick=${then(go)}><${Icon} n=${n} s=${32} />${label}</button>`;
  return html`<${Sheet} title=${it.name} cls="item" onDone=${done} head=${html`<span class="face"><${Food} name=${it.name} w=${166} /></span><div class="row who"><div class="grow"><h2 class=${it.name.length > 7 ? "long" : ""}>${it.name}</h2><p class="small calm">${info}</p></div><button class="done" onClick=${done}>完了</button></div>`}>
    <${Dial} value=${date} onChange=${setPick} />
    ${guide && html`<p class="guide">${guide}</p>`}
    ${it.reserve ? html`<div class="row" style="padding:12px 0;gap:14px"><b class="grow">数</b><${Step} value=${it.qty ?? 1} min=${1} set=${(q) => act.patch(it, { qty: q })} /></div>
      <div class="acts" style="grid-template-columns:repeat(3,1fr)"><${Act} n="plate" t="1つ使った" on go=${() => act.useReserve(it)} /><${Act} n="memo" t="買い物メモへ" go=${() => act.memo([it.name], "reserve")} /><${Act} n="bin" t="捨てた" go=${() => act.close(it, "discarded")} /></div>`
    : html`<div class="levels"><span>残り</span>${LEVELS.map(([l, v]) => html`<button class="lv" aria-pressed=${String(l === lv)} onClick=${() => act.remaining(it, v)}>${l}<i style=${`--p:${v * 100}%`} /></button>`)}</div>
      <div class="acts">${it.storage === "freezer" ? html`<${Act} n="ice" t="解凍した" go=${() => act.move(it, "fridge")} />` : html`<${Act} n="ice" t="冷凍した" go=${() => act.move(it, "freezer")} />`}<${Act} n="memo" t="買い物メモへ" go=${() => act.memo([it.name])} /><${Act} n="plate" t="使い切った" on go=${() => act.close(it, "used")} /><${Act} n="bin" t="捨てた" go=${() => act.close(it, "discarded")} /></div>`}
    <div class="more">${!it.reserve && html`<button class="chip" aria-pressed=${String(!!it.opened)} onClick=${() => { setPick(null); act.open(it, !it.opened); }}>${it.opened ? "開封ずみ" : "開封した"}</button>`}<button class="chip" aria-expanded=${String(edit)} onClick=${() => setEdit(!edit)}>名前・置き場所を直す</button></div>
    ${edit && html`<${Edit} it=${it} />`}</${Sheet}>`;
}
function Edit({ it }) {
  const [name, setName] = useState(it.name), save = () => { const n = name.trim(); if (n && n !== it.name) act.patch(it, { name: n, matched: C.computeExpiry({ name: n, baseDate: it.baseDate, storage: it.storage, opened: false }).matched }); };
  const at = it.reserve ? "reserve" : it.storage;
  return html`<div class="stack" style="padding:14px 0 6px"><input class="field" aria-label="品名" value=${name} onInput=${(e) => setName(e.target.value)} onBlur=${save} onKeyDown=${(e) => e.key === "Enter" && e.target.blur()} />
    <${Seg} label="置き場所" value=${at} list=${[["fridge", "冷蔵"], ["freezer", "冷凍"], ["pantry", "常温"], ["reserve", "備蓄"]]} pick=${(v) => { if (v === at) return; if (v === "reserve") { const g = D.reserveGuess(it.name); act.patch(it, { reserve: true, storage: "pantry", reserveKind: g.kind, per: g.per, qty: it.qty ?? 1 }); say(`${it.name}を備蓄の棚へ`); } else { if (it.reserve) act.patch(it, { reserve: false }); act.move({ ...it, reserve: false }, v); } }} />
    ${it.reserve && html`<${Kind} v=${it} set=${(p) => act.patch(it, p)} />`}</div>`;
}
/** 備蓄の種類と1つあたりの量 */
const Kind = ({ v, set }) => html`<${Seg} label="備蓄の種類" value=${v.reserveKind} list=${[["water", "水"], ["food", "食べ物"], ["other", "道具など"]]} pick=${(k) => set({ reserveKind: k, per: k === "water" ? 2 : k === "food" ? 1 : 0 })} />${v.reserveKind !== "other" && html`<div class="row" style="gap:12px"><b class="grow">1つあたり</b><${Step} value=${v.per} min=${0.5} by=${v.reserveKind === "water" ? 0.5 : 1} unit=${v.reserveKind === "water" ? "L" : "食"} set=${(per) => set({ per })} /></div>`}`;

/** よく入れる物：今ない物を多い順に */
function often() {
  const n = new Map();
  [...S.closed, ...S.items].filter((i) => i.status !== "moved" && !i.reserve && i.name.length <= 9).forEach((i) => { const k = C.canon(i.name), v = n.get(k) || { name: i.name, n: 0 }; n.set(k, { name: v.name, n: v.n + 1 }); });
  return [...n.values()].filter((x) => !S.items.some((i) => C.canon(i.name) === C.canon(x.name))).sort((a, b) => b.n - a.n).slice(0, 12).map((x) => x.name);
}
/** 入れる */
export function Add({ storage, reserve: rs = false }) {
  const [name, setName] = useState(""), [at, setAt] = useState(rs ? "reserve" : storage || ""), [qty, setQty] = useState(1), [date, setDate] = useState(null), t = today();
  const n = name.trim(), auto = n ? C.defaultStorage(n) : "fridge", place = at || auto, res = place === "reserve";
  const e = n ? D.expiryOf({ name: n, baseDate: t, storage: res ? "pantry" : place, learn: current().learn }) : null, list = often();
  const put = () => { if (!n) return; act.add([{ name: n, storage: res ? "pantry" : place, reserve: res, qty, printed: date || null, source: "manual" }]); setName(""); setQty(1); setDate(null); if (!rs) setAt(storage || ""); };
  const dates = (f) => run("期限を読み取っています", async () => { const r = await act.readDates(f); swap("check", { list: r.map((x) => ({ ...x, reserve: rs })), from: "date" }); });
  return html`<${Sheet} title="入れる"><div class="stack" style="padding-bottom:12px">
    <${Pick} capture onPick=${dates}><${Icon} n="date" />期限をまとめて撮る</${Pick}>
    <p class="calm small" style="margin-top:-6px">食品を並べて、印字の期限が写るように1枚。品名と日付を読み取ります。</p>
    <button class="cta line" onClick=${() => swap("shoot")}><${Icon} n="camera" s=${24} />冷蔵庫の中を撮って見くらべる</button>
    <div class="stack" style="padding-top:14px;border-top:1px solid var(--line)"><input class="field" placeholder="品名を書いて入れる" enterkeyhint="done" value=${name} onInput=${(x) => setName(x.target.value)} onKeyDown=${(x) => x.key === "Enter" && !x.isComposing && put()} />
      ${n ? html`<${Seg} label="置き場所" value=${place} pick=${setAt} list=${[["fridge", "冷蔵"], ["freezer", "冷凍"], ["pantry", "常温"], ["reserve", "備蓄"]]} />
        <label class="row" style="gap:10px"><b class="grow">期限</b><input class="field" type="date" style="width:auto;min-height:44px;font-size:15.5px" value=${date || e.expiry} onChange=${(x) => setDate(x.target.value || null)} /></label>${!date && html`<p class="calm small" style="margin-top:-8px">${e.learned ? "いつもの日数で決めました" : e.matched ? "目安の日数で決めました" : "目安がない食品です。日付を確かめてください"}</p>`}
        ${res && html`<div class="row"><b class="grow">数</b><${Step} value=${qty} min=${1} set=${setQty} /></div>`}<button class="cta" onClick=${put}>${n}を入れる</button>`
      : list.length > 0 && html`<p class="small"><b>よく入れる物</b></p><div class="row" style="gap:4px;overflow-x:auto;margin:-6px -20px 0;padding:0 16px 6px;scrollbar-width:none">${list.map((x) => html`<button key=${x} style="flex:none;width:84px;text-align:center" onClick=${() => act.add([{ name: x, storage: rs ? "pantry" : storage || C.defaultStorage(x), reserve: rs, source: "manual" }])}><span style="display:grid;place-items:center"><${Food} name=${x} w=${66} /></span><span class="nm">${x}</span></button>`)}</div>`}</div></div></${Sheet}>`;
}
export function Shoot() {
  const go = (st) => (f) => run("写っている食品を調べています", async () => { const d = await act.readFridge(f, st); swap("check", { from: "fridge", place: st, list: d.toAdd.map((name) => ({ name, date: null, storage: st })), missing: d.missing, same: d.matched.length }); });
  return html`<${Sheet} title="どこを撮りますか"><div class="stack" style="padding-bottom:14px">${Object.entries({ fridge: "冷蔵室", freezer: "冷凍室", pantry: "常温の棚" }).map(([k, v]) => html`<${Pick} capture onPick=${go(k)} cls="cta line"><${Icon} n="camera" s=${24} />${v}</${Pick}>`)}<p class="calm small">写っている物と在庫を見くらべて、増えた物と無くなった物を出します。勝手に消すことはありません。</p></div></${Sheet}>`;
}
/** 読み取った物を確かめてから入れる */
export function Check({ list, missing = [], from, same = 0 }) {
  const t = today(), [rows, setRows] = useState(() => list.map((x, k) => ({ ...x, k }))), [gone, setGone] = useState([]);
  const set = (k, p) => setRows(rows.map((r) => (r.k === k ? { ...r, ...p } : r)));
  const put = () => { if (rows.length) act.add(rows.map((r) => ({ name: r.name, storage: r.storage, printed: r.date, reserve: !!r.reserve, source: from === "date" ? "date" : "photo" }))); const u = missing.filter((m) => gone.includes(m.id)); if (u.length) { act.usedUp(u); say(`${rows.length ? `${rows.length}品を入れ、` : ""}${u.length}品を使い切りにしました`); } close(); };
  const label = [rows.length && `${rows.length}品を入れる`, gone.length && `${gone.length}品を使い切りにする`].filter(Boolean).join("・");
  return html`<${Full} title="読み取った物"><div class="body stack">
    ${rows.length > 0 && html`<p class="calm small">${from === "date" ? "" : "日付は目安です。"}違うところを直してから入れてください。</p>`}
    ${rows.map((r) => { const guess = D.expiryOf({ name: r.name || "?", baseDate: t, storage: r.storage, learn: current().learn }).expiry, d = r.date ? C.daysLeft(r.date, t) : 0;
      return html`<div key=${r.k} class="row" style="gap:10px;border-bottom:1px solid var(--line);padding-bottom:12px;align-items:flex-start"><${Food} name=${r.name} w=${58} /><div class="grow stack" style="gap:7px"><input class="field" aria-label="品名" style="min-height:44px" value=${r.name} onInput=${(e) => set(r.k, { name: e.target.value })} />
        <div class="row" style="gap:8px"><input class="field" type="date" aria-label="期限" style="min-height:44px;font-size:15px;padding:0 10px" value=${r.date || guess} onChange=${(e) => set(r.k, { date: e.target.value || null })} /><select class="field" aria-label="置き場所" style="min-height:44px;font-size:15px;width:104px;flex:none" value=${r.reserve ? "reserve" : r.storage} onChange=${(e) => set(r.k, e.target.value === "reserve" ? { reserve: true, storage: "pantry" } : { reserve: false, storage: e.target.value })}>${[["fridge", "冷蔵"], ["freezer", "冷凍"], ["pantry", "常温"], ["reserve", "備蓄"]].map(([v, l]) => html`<option value=${v} selected=${v === (r.reserve ? "reserve" : r.storage)}>${l}</option>`)}</select></div>
        ${!r.date ? from === "date" && html`<span class="small warm"><b>期限が読めませんでした。目安の日付です</b></span>` : d < 0 ? html`<span class="small red"><b>もう過ぎた日付です。確かめてください</b></span>` : d > 1100 ? html`<span class="small warm"><b>3年より先の日付です。確かめてください</b></span>` : ""}</div>
        <button class="ico" aria-label=${`${r.name}を入れない`} onClick=${() => setRows(rows.filter((x) => x.k !== r.k))}><${Icon} n="close" s=${22} /></button></div>`; })}
    ${missing.length > 0 && html`<div class="stack"><h2 style="font-size:17px">写っていなかった物</h2><p class="calm small" style="margin-top:-8px">使い切った物があれば選んでください。</p><${Chips} label="使い切った物" list=${missing.map((m) => [m.id, m.name])} on=${(v) => gone.includes(v)} pick=${(v) => setGone(gone.includes(v) ? gone.filter((x) => x !== v) : [...gone, v])} /></div>`}
    ${same > 0 && html`<p class="calm small">ほかの${same}品は在庫と合っています。</p>`}${!rows.length && !missing.length && html`<p>在庫と同じでした。変えるところはありません。</p>`}
    <button class="cta" disabled=${!label || rows.some((r) => !r.name.trim())} onClick=${put}>${label || "選んだ物はありません"}</button></div></${Full}>`;
}
/** 冷蔵庫の切り替え・追加 */
export function Fridges() {
  const [name, setName] = useState(""), [code, setCode] = useState(""), now = current();
  return html`<${Sheet} title="冷蔵庫を選ぶ"><div class="stack" style="padding-bottom:14px">${S.fridges.map((f) => html`<button class=${`cta ${f.id === now.id ? "" : "line"}`} onClick=${() => { act.switchFridge(f.id); close(); }}>${f.name}</button>`)}
    <${NewFridge} name=${name} setName=${setName} code=${code} setCode=${setCode} after=${close} /></div></${Sheet}>`;
}
export const NewFridge = ({ name, setName, code, setCode, after = () => {} }) => html`<div class="stack" style="border-top:1px solid var(--line);padding-top:14px"><b>新しく作る</b><div class="row" style="gap:8px"><input class="field" placeholder="例：瑞希の家" value=${name} onInput=${(e) => setName(e.target.value)} /><button class="cta slim" style="width:auto;flex:none" disabled=${!name.trim()} onClick=${() => run("作っています", async () => { await act.createFridge(name); after(); })}>作る</button></div>
    <b>招待コードで参加する</b><div class="row" style="gap:8px"><input class="field" placeholder="6文字のコード" maxlength="8" autocapitalize="characters" autocomplete="off" value=${code} onInput=${(e) => setCode(e.target.value)} /><button class="cta slim" style="width:auto;flex:none" disabled=${code.trim().length < 6} onClick=${() => run("参加しています", async () => { await act.joinFridge(code); after(); })}>参加</button></div></div>`;
