// 買い物メモ：扉に磁石で留めた紙
import { html, useState } from "../vendor/htm-preact.js";
import { S, act, C, D } from "../store.js";
import { foodPic } from "../pictures.js";
import { Food, Head, Icon, useAwake } from "./parts.js";

const WHY = { staple: "いつも切らさない物", forecast: "もうすぐなくなりそう", daily: "そろそろ切れそう", reserve: "備蓄の買い足し" };
const Box = ({ on }) => html`<svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><path d="M4.500 5.500 23.500 4.500 23 23.500 5 23Z" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linejoin="round" />${on && html`<path d="M7 13.500 12.500 19.500 25 2" fill="none" stroke="var(--chk)" stroke-width="3.200" stroke-linecap="round" stroke-linejoin="round" />`}</svg>`;

function Line({ s, opened, open }) {
  const [name, setName] = useState(s.name), have = !s.checked && C.stockNote(s.name, S.items.filter((i) => !i.reserve)), why = [WHY[s.reason], s.note, have].filter(Boolean).join("。"), pic = !D.isDailyRow(s) && !foodPic(s.name).taped;
  return html`<div class=${`line ${s.checked ? "off" : ""}`}><button class="box" aria-label=${`${s.name}を買った`} aria-pressed=${String(s.checked)} onClick=${() => act.check(s, !s.checked)}><${Box} on=${s.checked} /></button>
      <button class="t" aria-expanded=${String(opened)} onClick=${open}><b>${s.name}</b>${why && html`<span>${why}</span>`}</button>${pic && html`<${Food} name=${s.name} w=${56} />`}</div>
    ${opened && html`<div class="row" style="gap:8px;padding:8px 0;border-bottom:1px solid var(--pline)"><input class="grow" aria-label="品名を直す" style="min-width:0;height:44px;border:0;border-bottom:2px solid currentColor;background:none;font-size:18px" value=${name} onInput=${(e) => setName(e.target.value)} onKeyDown=${(e) => e.key === "Enter" && e.target.blur()} onBlur=${() => name.trim() && name !== s.name && act.rename(s, name)} /><button class="mini" onClick=${() => act.erase(s)}>消す</button></div>`}`;
}
export function Shop() {
  const [draft, setDraft] = useState(""), [at, setAt] = useState(null), food = S.shopping.filter((s) => !D.isDailyRow(s)), daily = S.shopping.filter(D.isDailyRow), got = S.shopping.filter((s) => s.checked), nf = got.filter((s) => !D.isDailyRow(s)).length, on = S.shopMode || got.length > 0;
  useAwake(S.shopMode);
  const put = () => { if (draft.trim()) act.memo(draft.split(/[、,\n]/)); setDraft(""); }, line = (s) => html`<${Line} key=${s.id} s=${s} opened=${at === s.id} open=${() => setAt(at === s.id ? null : s.id)} />`;
  return html`<div class="steel" /><div class="page"><${Head} title="買い物メモ" /><main>
      <div class="sheetpaper hand"><span class="mag" style="left:34px" /><span class="mag" style="right:30px;background-position:100% 0" />
        ${food.map(line)}${daily.length > 0 && html`<p class="paperhead">日用品</p>${daily.map(line)}`}
        ${S.ready.shopping && !S.shopping.length && html`<p style="padding:6px 0 4px;font-size:16px;line-height:1.7">買う物はありません。<br />足りない物は下に書けます。</p>`}
        <label class="write"><${Icon} n="plus" s=${26} /><input type="text" class="hand" placeholder="買う物を書く" enterkeyhint="done" value=${draft} onInput=${(e) => setDraft(e.target.value)} onKeyDown=${(e) => e.key === "Enter" && !e.isComposing && put()} onBlur=${put} /></label></div>
      ${S.shopping.length > 0 && html`<div class="mode"><button class=${on ? "" : "off"} aria-pressed=${String(on)} onClick=${() => (on ? act.finish() : act.shopMode(true))}><b>${on ? "買い物を終える" : "買い物を始める"}</b><span>${!on ? "お店で買った物にチェックを付けます。画面は消えません" : nf ? `チェックした食品${nf}品を冷蔵庫に入れます` : got.length ? "チェックした日用品をメモから消します" : "買った物にチェックを付けてください"}</span></button></div>`}
    </main></div>`;
}
