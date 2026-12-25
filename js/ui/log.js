// 記録：食べきった品数と、料理の写真
import { html, useEffect, useState } from "../vendor/htm-preact.js";
import { S, act, members, nameOf, today, D } from "../store.js";
import { close, open } from "./route.js";
import { Food, Head, Heart, Icon, Sheet, Shot, md, wd } from "./parts.js";

const shift = (ym, n) => { const [y, m] = ym.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7); };
const Hearts = ({ m }) => members().map((id, i) => html`<${Heart} who=${i} name=${nameOf(id)} on=${m.again?.[id]} onClick=${() => id === S.user.uid && act.again(m, !m.again?.[id])} />`);
export function Log() {
  const now = today().slice(0, 7), [ym, setYm] = useState(now), l = D.monthLog(S.closed, ym), M = `${+ym.slice(5)}月`, d = l.prevYen - l.yen, meals = S.meals.filter((m) => m.date?.startsWith(ym)), show = l.foods.slice(0, 40);
  useEffect(() => act.lookBack(ym), [ym]);
  // 磁石の色と傾きは順番で決める（読み直しても動かない）
  return html`<div class="steel" /><div class="page"><${Head} title="食べた記録" /><main>
    <div style="padding:4px 20px 0"><div class="row"><p class="grow" style="font-size:19px;font-weight:700;line-height:1.45">${l.total ? html`${M}は${l.total}品のうち<br />${l.eaten === l.total ? "全部" : `${l.eaten}品を`}食べきりました` : html`${M}に使い切った物は<br />まだありません`}</p>
        <button class="ico" aria-label="前の月" onClick=${() => setYm(shift(ym, -1))}><${Icon} n="back" /></button><button class="ico" aria-label="次の月" style="transform:scaleX(-1)" disabled=${ym >= now} onClick=${() => setYm(shift(ym, 1))}><${Icon} n="back" /></button></div>
      <div class="eaten">${show.map((f) => html`<span class=${f.lost ? "lost" : ""} role="img" aria-label=${`${f.name}${f.lost ? "は捨てた" : ""}`}><${Food} name=${f.name} w=${36} />${f.lost && html`<svg class="x" width="38" height="38" viewBox="0 0 38 38"><path d="M10 12 28 30M28 12 10 30" stroke="var(--red)" stroke-width="3" stroke-linecap="round" /></svg>`}</span>`)}</div>
      ${l.foods.length > show.length && html`<p class="small">ほか${l.foods.length - show.length}品</p>`}
      ${l.total > 0 && html`<p style="margin-top:8px;font-size:14px;font-weight:700">${l.lost ? `捨てたのは${l.lost}品${l.yen ? `で${l.yen.toLocaleString()}円分` : ""}` : "捨てた物はありません"}${l.yen || l.prevYen ? html`<br />${d > 0 ? `先月より${d.toLocaleString()}円へりました` : d < 0 ? `先月より${(-d).toLocaleString()}円ふえました` : "先月と同じです"}` : ""}</p>`}</div>
    ${meals.length ? html`<div class="prints">${meals.map((m, i) => html`<figure class="print" key=${m.id} style=${`transform:rotate(${[-1.6, 1.3, 1.1, -1.5][i % 4]}deg)`}><span class="mag" style=${`background-position:${[0, 50, 100, 50, 0, 100][i % 6]}% 0`} /><button style="display:block;width:100%" aria-label=${`${m.title}を開く`} onClick=${() => open("meal", { id: m.id })}><${Shot} r=${m} /></button><figcaption class="hand"><span>${m.title}</span><${Hearts} m=${m} /></figcaption></figure>`)}</div>`
      : html`<p style="padding:30px 20px 0;font-weight:700">${M}に作った料理はまだありません。<br />作り方の画面で「作った」を押すと、ここに写真が貼られます。</p>`}</main></div>`;
}
export function Meal({ id }) {
  const m = S.meals.find((x) => x.id === id); if (!m) return "";
  return html`<${Sheet} title=${m.title}><div class="stack" style="padding-bottom:14px"><${Shot} r=${m} /><p class="calm">${md(m.date)}（${wd(m.date)}）に${nameOf(m.by)}が記録${m.photo ? "" : "。写真は見本です"}</p>
    <div class="row"><b class="grow">また作りたい</b><${Hearts} m=${m} /></div><button class="cta line" onClick=${() => { act.dropMeal(m); close(); }}>この記録を消す</button></div></${Sheet}>`;
}
