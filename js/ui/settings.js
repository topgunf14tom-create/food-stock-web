// 設定
import { html, useState } from "../vendor/htm-preact.js";
import { S, act, current, members, nameOf, native, run, C } from "../store.js";
import { close } from "./route.js";
import { Chips, Full, Seg, Step, enter } from "./parts.js";
import { reserveOf } from "./stock.js";

const PANTRY = "塩,こしょう,砂糖,醤油,味噌,みりん,酒,酢,サラダ油,ごま油,オリーブオイル,バター,小麦粉,片栗粉,めんつゆ,顆粒だし,コンソメ,鶏ガラスープの素,ケチャップ,マヨネーズ,ウスターソース,オイスターソース,豆板醤,ポン酢,カレー粉,にんにくチューブ,しょうがチューブ,わさび,からし,七味".split(",");
const TOOLS = "フライパン,鍋,電子レンジ,炊飯器,トースター,オーブン,魚焼きグリル,圧力鍋,土鍋,ホットプレート,ミキサー,蒸し器".split(",");
/** よくある物から選び、無い物は書き足す */
function Pickup({ field, base, place }) {
  const [v, setV] = useState(""), mine = current()[field] || [], list = [...base, ...mine.filter((x) => !base.includes(x))], put = () => { if (v.trim()) act.tag(field, v, true); setV(""); };
  return html`<${Chips} label=${place} list=${list} on=${(x) => mine.includes(x)} pick=${(x) => act.tag(field, x, !mine.includes(x))} /><${Write} v=${v} setV=${setV} put=${put} place=${place} />`;
}
const Write = ({ v, setV, put, place }) => html`<div class="row" style="gap:8px"><input class="field" placeholder=${place} value=${v} onInput=${(e) => setV(e.target.value)} onKeyDown=${(e) => enter(e) && put()} /><button class="cta slim" style="width:auto;flex:none" disabled=${!v.trim()} onClick=${put}>足す</button></div>`;
function Tags({ list, drop, put, place }) {
  const [v, setV] = useState("");
  return html`${list.length > 0 && html`<div class="chips">${list.map((x) => html`<button class="chip" aria-label=${`${x}を外す`} onClick=${() => drop(x)}>${x}　×</button>`)}</div>`}<${Write} v=${v} setV=${setV} place=${place} put=${() => { if (v.trim()) put(v.trim()); setV(""); }} />`;
}
/** スマホのカレンダー（アプリの中だけ）。許可ずみだとスマホは何も出さないので、今どうなっているかをここに書く */
function Calendar() {
  const { titles, state } = S.cal, hit = titles.filter((t) => /出張|来客|お客/.test(t)), ask = (label) => html`<button class="cta line" onClick=${act.askCalendar}>${label}</button>`;
  return html`<section><h2>カレンダーの予定</h2><p>「出張」の日は自分の夕飯を「いらない」に、「来客」の日は2人分増やします。</p><div class="stack" style="gap:10px" role="status">
    ${state === "ok" ? html`<p><b>カレンダーを見ています。</b>${hit.length ? `今日は「${hit.join("」「")}」があるので、夕飯の人数に入れています。` : titles.length ? `今日の予定は${titles.length}件で、出張・来客はありません。` : "今日の予定はありません。"}</p>`
      : state === "off" ? html`<p><b class="warm">カレンダーの許可がオフになっています。</b>スマホの設定で「権限」→「カレンダー」→「許可する」を選んでください。</p><button class="cta line" onClick=${() => native.openSettings()}>スマホの設定を開く</button>`
      : state === "none" ? html`<p><b>今日の予定は見つかりませんでした。</b>予定があるのに出ないときは、スマホの設定 → アプリ → 食品管理 → 権限 → カレンダーを「許可する」にしてください。</p>${ask("もう一度見る")}`
      : ask("スマホのカレンダーを見る許可を出す")}</div></section>`;
}
export function Settings() {
  const f = current(), r = reserveOf(f), mine = f.prefs?.[S.user.uid]?.dislikes || [], others = S.fridges.filter((x) => x.id !== f.id), [ask, setAsk] = useState(null), [name, setName] = useState(f.name), ios = /iPhone|iPad/.test(navigator.userAgent);
  return html`<${Full} title="設定"><div class="body set">
    <section><h2>この冷蔵庫</h2><input class="field" aria-label="冷蔵庫の名前" value=${name} onInput=${(e) => setName(e.target.value)} onBlur=${() => name.trim() && name !== f.name && act.fridge({ name: name.trim() })} />
      <p>使っている人：${members().map(nameOf).join("、")}</p><p>もう1人を招待するコード</p><div class="code">${f.inviteCode}</div></section>
    <section><h2>昼と夜の表示</h2><p>「自動」はスマホの設定に合わせます。ランプを押すと、その表示のままになります。</p><${Seg} label="昼と夜の表示" value=${S.theme} pick=${act.theme} list=${[["auto", "自動"], ["day", "昼"], ["night", "夜"]]} /></section>
    <section><h2>うちの調味料</h2><p>ある物を選ぶと、レシピの「買い足す物」から外れ、ある物で味つけする料理になります。</p><${Pickup} field="pantry" base=${PANTRY} place="ほかの調味料" /></section>
    <section><h2>うちの道具</h2><p>選んだ道具だけで作れる料理にします。1つも選ばなければ気にしません。</p><${Pickup} field="tools" base=${TOOLS} place="ほかの道具" /></section>
    <section><h2>いつも切らさない物</h2><p>冷蔵庫から無くなると、買い物メモに自動で書きます。</p><${Tags} list=${f.staples || []} drop=${(x) => act.tag("staples", x, false)} put=${(x) => act.tag("staples", x, true)} place="例：卵" /></section>
    <section><h2>自分の苦手な食材</h2><p>レシピに使いません。</p><${Tags} list=${mine} drop=${(x) => act.dislike(x, false)} put=${(x) => act.dislike(x, true)} place="例：パクチー" /></section>
    <section><h2>備蓄の目安</h2><div class="row"><b class="grow">人数</b><${Step} value=${r.people} min=${1} max=${12} unit="人" set=${(people) => act.fridge({ reserve: { ...r, people } })} /></div><div class="row"><b class="grow">日数</b><${Step} value=${r.days} min=${3} max=${14} unit="日" set=${(days) => act.fridge({ reserve: { ...r, days } })} /></div><p>国の目安は最低3日分、できれば1週間分です。</p></section>
    <section><h2>冷凍室の大きさ</h2><div class="row"><b class="grow">だいたい入る数</b><${Step} value=${f.freezerCapacity || 30} min=${5} max=${200} by=${5} unit="品" set=${(n) => act.fridge({ freezerCapacity: n })} /></div></section>
    <section><h2>期限のお知らせ</h2><select class="field" aria-label="お知らせの時刻" onChange=${(e) => act.notifyHour(+e.target.value)}>${Array.from({ length: 24 }, (_, h) => html`<option value=${h} selected=${h === S.me.notifyHour}>毎日${h}時ごろ</option>`)}</select>
      ${native ? html`<p>期限が2日以内の物があると、このスマホに知らせます。</p>` : html`<p>${ios ? "iPhoneは「ホーム画面に追加」したアイコンから開くと受け取れます。" : "Androidはアプリ版が確実に届きます。"}数分から30分ほど遅れることがあります。</p><button class="cta line" onClick=${() => run("設定しています", act.enableNotify)}>このスマホで受け取る</button>`}</section>
    ${native && html`<${Calendar} />`}
    ${others.length > 0 && html`<section><h2>冷蔵庫をまとめる</h2><p>一緒に住み始めたときに使います。「${f.name}」の中身を移して、この冷蔵庫は閉じます。</p>${others.map((o) => (ask === o.id ? html`<div class="stack" key=${o.id}><b>「${f.name}」の${S.items.length}品を「${o.name}」へ移します。元には戻せません。</b><button class="cta" onClick=${() => run("移しています", async () => { await act.merge(o.id); close(); })}>移してまとめる</button><button class="cta line" onClick=${() => setAsk(null)}>やめる</button></div>` : html`<button class="cta line" key=${o.id} onClick=${() => setAsk(o.id)}>「${o.name}」へ移す</button>`))}</section>`}
    <section><p>${S.user.email || ""}</p><button class="cta line" onClick=${() => { close(); act.logout(); }}>ログアウト</button></section></div></${Full}>`;
}
