// レシピ：使い切り・作りたい物・1週間・レシピ帳、作り方、作った
import { html, useEffect, useState } from "../vendor/htm-preact.js";
import { S, act, current, dinner, members, nameOf, run, today, C, D } from "../store.js";
import { close, open, swap } from "./route.js";
import { Chips, Dish, Food, Full, Head, Icon, Pick, Seg, Sheet, Shot, dishView, enter, md, tone, topEdge, wd } from "./parts.js";

const TABS = [["useup", "使い切り"], ["dish", "作りたい物"], ["week", "1週間"], ["book", "レシピ帳"]], CONDS = ["15分以内", "レンジだけ", "洗い物少なめ"];
let last = "useup"; // ほかの画面から戻ったときに同じところを開く
export const showRecipeTab = (t) => { last = t; };
const pantry = () => current().pantry || [];
const missText = (r) => { if (!r.ingredients) return ""; const m = D.missingFor(r, S.items, pantry()); return !m.length ? "買い足しはありません" : m.length <= 2 ? `${m.join("と")}を買い足す` : `${m[0]}など${m.length}品を買い足す`; };
const meta = (r) => [r.minutes ? `${r.minutes}分` : "", r.servings ? `${r.servings}人分` : ""].filter(Boolean).join("、");
/** この料理で使う在庫（期限の近い順、同じ物は1回） */
const usesOf = (r) => { const m = new Map(); (r.ingredients || []).forEach((g) => { const it = D.stockFor(g.name, S.items); if (it) m.set(it.id, it); }); return [...m.values()].sort((a, b) => a.expiry.localeCompare(b.expiry)); };
const Uses = ({ list }) => html`<div class="uses">${list.slice(0, 3).map((it) => html`<span key=${it.id} class=${tone(it.expiry)}><${Food} name=${it.name} w=${50} />${D.leftLabel(it.expiry, today())}</span>`)}</div>`;

/** 夕飯いる？ */
function Dine({ date = today(), title = "今日の夕飯" }) {
  const d = dinner(date), S_ = [["eat", "いる"], ["skip", "いらない"], ["late", "遅い"]];
  return html`<section class="dine"><div class="row"><b class="grow">${title}</b><span class="small calm">${d.servings ? `${d.servings}人分${d.late ? `（${d.late}人分は取り置き）` : ""}` : "作らない日"}</span></div>${members().map((id) => html`<div class="p" key=${id}><span class="cut">${nameOf(id)}</span><${Seg} label=${`${nameOf(id)}の夕飯`} list=${S_} value=${d.ans[id] || "eat"} pick=${(v) => act.dinner(date, id, v)} /></div>`)}</section>`;
}
const think = (mode) => run(mode === "week" ? "献立を考えています" : mode === "dish" ? "作り方を調べています" : "料理を考えています", () => act.suggest(mode));
const Conds = () => html`<${Chips} label="条件" list=${CONDS} on=${(c) => S.rq.conds.includes(c)} pick=${(c) => act.conds(c)} />`;
const readShots = (files) => run("レシピを読み取っています", async () => { const r = await act.readRecipe(files); open("dish", { r }); });

function Useup({ tabs }) {
  const g = S.sug?.mode === "useup" ? S.sug : null, [top, setTop] = useState(0), r = g?.list[top] || g?.list[0], soon = S.items.filter((i) => !i.reserve && C.daysLeft(i.expiry, today()) >= 0).slice(0, 3), v = r && dishView(r);
  return html`<div class="hero">${r ? html`<${Dish} r=${r} big />` : html`<${Dish} big r=${{ title: "", ingredients: soon }} />`}<div class="over"><${Head} title="レシピ" />${tabs}</div>${r && !v.own && html`<span class="note">写真は見本です</span>`}</div>
    <div class="txt stack">${r ? html`<div><h2>${r.title}</h2><div class="row" style="gap:12px;padding-top:5px"><p class="grow calm small">${meta(r)}<br />${missText(r)}</p><${Uses} list=${usesOf(r)} /></div></div>
        <button class="cta" onClick=${() => open("dish", { r })}>作り方を見る</button>
        ${g.list.length > 1 && html`<div class="cards">${g.list.map((x, i) => i !== (g.list[top] ? top : 0) && html`<button class="card" key=${i} onClick=${() => { setTop(i); scrollTo({ top: 0, behavior: "smooth" }); }}><${Shot} r=${x} /><b>${x.title}</b><span class="w">${x.minutes ? `${x.minutes}分。` : ""}${missText(x)}</span></button>`)}</div>`}`
      : html`<h2>${soon.length ? `${soon.map((i) => i.name).join("・")}を使い切る` : "冷蔵庫に食品がありません"}</h2><p class="calm small" style="margin-top:-6px">${soon.length ? "期限の近い物から使う料理を3つ考えます。天気、食費の残り、2人の好みも合わせます。" : "食品を入れると、使い切る料理を考えられます。"}</p>`}
      <${Dine} /><div class="stack" style="gap:10px"><b class="small">条件</b><${Conds} /></div>
      <button class=${`cta ${r ? "line" : ""}`} disabled=${!soon.length} onClick=${() => think("useup").then(() => { setTop(0); scrollTo(0, 0); })}>${r ? "ほかの料理を考える" : "料理を3つ考える"}</button></div>`;
}
function Want() {
  const [dish, setDish] = useState(S.rq.dish), go = () => { if (!dish.trim()) return; S.rq.dish = dish; think("dish").then((g) => { if (g) open("dish", { r: g.list[0] }); }); };
  return html`<div class="txt stack" style="padding-top:18px"><h2>作りたい料理は？</h2><input class="field" placeholder="例：肉じゃが" enterkeyhint="go" value=${dish} onInput=${(e) => setDish(e.target.value)} onKeyDown=${(e) => enter(e) && go()} /><${Conds} /><button class="cta" disabled=${!dish.trim()} onClick=${go}>作り方と足りない物を調べる</button>
    <div class="stack" style="border-top:1px solid var(--line);padding-top:18px;margin-top:6px"><h2 style="font-size:19px">スクショや写真のレシピ</h2><p class="calm small" style="margin-top:-8px">SNSのスクショ、本や箱の裏のレシピを読み取り、足りない物を買い物メモに書きます。長いレシピは4枚まで一緒に選べます。</p><${Pick} multiple cls="cta line" onPick=${readShots}><${Icon} n="camera" s=${24} />画像を選ぶ</${Pick}></div></div>`;
}
function Week() {
  const t = today(), g = S.sug?.mode === "week" ? S.sug : null, plan = S.plans.find((p) => p.days?.some((d) => d.date >= t)), [days, setDays] = useState(S.rq.days), [again, setAgain] = useState(false);
  const Row = ({ d, r }) => { const n = dinner(d); return html`<button class="day" onClick=${() => open(r.steps || r.ingredients ? "dish" : "day", { r, date: d })}><span class="d">${wd(d)}<strong>${md(d)}</strong>${d === t && html`<em>今日</em>`}</span><${Shot} r=${r} /><span><b>${r.title}</b><span class="small calm">${n.servings ? `${n.servings}人分` : "夕飯なし"}${n.late ? "、取り置きあり" : ""}<br />${missText(r)}</span></span></button>`; };
  const list = g ? g.list.map((r) => ({ d: r.date, r })) : plan && !again ? plan.days.filter((d) => d.date >= t).map((d) => ({ d: d.date, r: d.recipe || { title: d.title } })) : null;
  const make = () => { S.rq.days = days; think("week").then(() => scrollTo(0, 0)); };
  return html`<div class="txt stack" style="padding-top:18px">${list ? html`<h2>${md(list[0].d)}から${md(list.at(-1).d)}の献立</h2>${g && html`<p class="calm small" style="margin-top:-8px">まだ決まっていません。よければ下のボタンで決めてください。</p>`}<div>${list.map((x) => html`<${Row} key=${x.d} ...${x} />`)}</div>
      ${g ? html`<button class="cta" onClick=${() => { act.savePlan(g.list); setAgain(false); }}>この献立に決めて、足りない物をメモに書く</button>` : html`<button class="cta line" onClick=${() => setAgain(true)}>献立を作り直す</button>`}` : html`<h2>期限の順に使い切る献立</h2>`}
    ${(!list || g) && html`<${Seg} label="日数" value=${days} pick=${setDays} list=${[[3, "3日"], [5, "5日"], [7, "7日"]]} /><${Conds} /><button class=${`cta ${g ? "line" : ""}`} onClick=${make}>${g ? "考え直す" : `${days}日分の献立を考える`}</button>${again && !g && html`<button class="link" onClick=${() => setAgain(false)}>今の献立に戻る</button>`}`}
    <h2 style="font-size:19px;padding-top:8px">夕飯いる？</h2><p class="calm small" style="margin-top:-8px">いらない日は献立から外し、人数も合わせます。何も選ばなければ「いる」です。</p>${Array.from({ length: 7 }, (_, i) => C.addDays(t, i)).map((d, i) => html`<${Dine} key=${d} date=${d} title=${i === 0 ? "今日" : `${md(d)}（${wd(d)}）`} />`)}</div>`;
}
function Book() {
  const [q, setQ] = useState(""), k = C.normalizeName(q), list = S.recipes.filter((r) => !k || C.normalizeName(r.title + (r.ingredients || []).map((g) => g.name).join("")).includes(k));
  return html`<div class="txt stack" style="padding-top:18px">${S.recipes.length > 6 && html`<input class="field" type="search" placeholder="料理名や材料でさがす" value=${q} onInput=${(e) => setQ(e.target.value)} />`}
    ${list.length ? html`<div class="cards">${list.map((r) => html`<button class="card" key=${r.id} onClick=${() => open("dish", { r })}><${Shot} r=${r} /><b>${r.title}</b><span class="w">${meta(r)}${meta(r) && "。"}${missText(r)}</span></button>`)}</div>` : html`<h2>${S.recipes.length ? "見つかりませんでした" : "まだレシピがありません"}</h2>${!S.recipes.length && html`<p class="calm small" style="margin-top:-8px">作り方の画面で「レシピ帳に入れる」を押すと、ここに並びます。スクショのレシピも入れられます。</p>`}`}
    <${Pick} multiple cls="cta line" onPick=${readShots}><${Icon} n="camera" s=${24} />スクショからレシピを入れる</${Pick}></div>`;
}
export function Recipe() {
  const [t, setT] = useState(last);
  useEffect(topEdge, [t]);
  const go = (v) => { last = v; setT(v); scrollTo(0, 0); }, tabs = html`<div class="tabs" role="group" aria-label="レシピの種類">${TABS.map(([v, l]) => html`<button aria-current=${v === t ? "true" : undefined} onClick=${() => go(v)}>${l}</button>`)}</div>`;
  return html`<div class="page panel"><main>${t === "useup" ? html`<${Useup} tabs=${tabs} />` : html`<div class="plain"><${Head} title="レシピ" />${tabs}</div>${t === "dish" ? html`<${Want} />` : t === "week" ? html`<${Week} />` : html`<${Book} />`}`}</main></div>`;
}

/** 作り方 */
export function DishPage({ r }) {
  const v = dishView(r), miss = D.missingFor(r, S.items, pantry()), saved = S.recipes.find((x) => C.normalizeName(x.title) === C.normalizeName(r.title));
  return html`<${Full} title="作り方"><div class="hero" style="height:calc(var(--u) * 250)"><${Dish} r=${r} big />${!v.own && html`<span class="note">写真は見本です</span>`}</div>
    <div class="body stack" style="padding-top:14px"><div><h2 class="dish">${r.title}</h2><p class="calm small">${[meta(r), miss.length ? `足りない物は${miss.length}品` : "買い足しはありません"].filter(Boolean).join("。")}</p></div>
      ${r.steps?.length > 0 && html`<button class="cta" onClick=${() => open("cook", { r })}><${Icon} n="play" s=${20} />作りながら見る</button>`}
      <ul class="ing">${(r.ingredients || []).map((g) => { const it = D.stockFor(g.name, S.items), m = miss.includes(g.name); return html`<li><${Food} name=${it?.name || g.name} w=${40} /><b>${g.name}<span class="calm small">　${g.amount}</span></b><span class=${`have ${m ? "warm" : it ? tone(it.expiry) : "calm"}`}>${m ? "買い足す" : it ? D.leftLabel(it.expiry, today()) : "家にある"}</span></li>`; })}</ul>
      ${miss.length > 0 && html`<button class="cta line" onClick=${() => act.missing([r])}>足りない${miss.length}品を買い物メモに書く</button>`}
      ${r.steps?.length ? html`<h2 style="font-size:18px;padding-top:6px">手順</h2><ol class="steps">${r.steps.map((s) => html`<li>${s}</li>`)}</ol>` : html`<p class="calm small">手順は読み取れませんでした。動画で確かめられます。</p>`}
      <button class="cta" onClick=${() => open("cooked", { r })}>作った</button>
      ${saved ? html`<button class="cta line" onClick=${() => { act.dropRecipe(saved); if (r.id) close(); }}>レシピ帳から消す</button>` : html`<button class="cta line" onClick=${() => act.saveRecipe(r)}><${Icon} n="book" s=${24} />レシピ帳に入れる</button>`}
      <a class="cta line" href=${`https://www.youtube.com/results?search_query=${encodeURIComponent(`${r.title} 作り方`)}`} target="_blank" rel="noopener" style="text-decoration:none"><${Icon} n="video" s=${24} />作り方の動画をさがす</a></div></${Full}>`;
}
/** 前の版で保存した献立（料理名だけ）を開いたとき */
export function DayPage({ r }) {
  return html`<${Sheet} title=${r.title}><div class="stack" style="padding-bottom:14px"><p class="calm small">この献立には作り方が残っていません。</p><button class="cta" onClick=${() => { S.rq.dish = r.title; think("dish").then((g) => { if (g) swap("dish", { r: g.list[0] }); }); }}>作り方を調べる</button></div></${Sheet}>`;
}
/** 作った：使った分だけ在庫を減らす */
export function Cooked({ r }) {
  const list = usesOf(r), [uses, setUses] = useState(() => Object.fromEntries(list.map((i) => [i.id, D.useGuess(i.name, (r.ingredients || []).find((g) => D.stockFor(g.name, S.items)?.id === i.id)?.amount)]))), [file, setFile] = useState(null), [url, setUrl] = useState("");
  return html`<${Sheet} title=${`${r.title}を作った`}><div class="stack" style="padding-bottom:12px">${list.length ? html`<p class="calm small">使った分だけ在庫を減らします。違うところを直してください。</p>` : html`<p class="calm small">在庫と合う材料はありませんでした。</p>`}
    ${list.map((i) => html`<div key=${i.id} class="row" style="gap:10px"><${Food} name=${i.name} w=${46} /><div class="grow"><b class="small">${i.name}</b><${Seg} label=${`${i.name}を使った量`} value=${uses[i.id]} pick=${(v) => setUses({ ...uses, [i.id]: v })} list=${[[0, "なし"], [0.25, "少し"], [0.5, "半分"], [1, "全部"]]} /></div></div>`)}
    ${url && html`<img src=${url} alt="料理の写真" style="width:100%;max-height:200px;object-fit:cover;border-radius:8px" />`}<${Pick} cls="cta line" onPick=${(f) => { setFile(f); setUrl(URL.createObjectURL(f)); }}><${Icon} n="camera" s=${24} />${file ? "写真を選び直す" : "料理の写真を付ける"}</${Pick}>
    <button class="cta" onClick=${() => run("記録しています", () => act.cooked(r, uses, file)).then((ok) => ok && close(2))}>記録する</button></div></${Sheet}>`;
}
