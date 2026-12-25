// 食品管理：画面の組み立て（計算は core*.js、データは store.js、部品は ui/）
import { html, render, useEffect, useState } from "./vendor/htm-preact.js";
import { S, act, current, hush, native, onChange, run, say } from "./store.js";
import { R, open, tab } from "./ui/route.js";
import { Food, Icon, isNight, topEdge } from "./ui/parts.js";
import { Add, Check, Fridges, Item, NewFridge, Shelf, Shoot, Stock } from "./ui/stock.js";
import { Shop } from "./ui/shop.js";
import { Cooked, DayPage, DishPage, Recipe } from "./ui/recipe.js";
import { Cook, Timers, timerCount } from "./ui/cook.js";
import { Log, Meal } from "./ui/log.js";
import { Settings } from "./ui/settings.js";

const TAB = { stock: Stock, shop: Shop, recipe: Recipe, log: Log };
const LAYER = { item: Item, shelf: Shelf, add: Add, shoot: Shoot, check: Check, fridges: Fridges, dish: DishPage, day: DayPage, cooked: Cooked, cook: Cook, meal: Meal, settings: Settings };

function Nav() {
  const left = S.shopping.filter((s) => !s.checked).length, t = (k, l, n) => html`<button class="tab" aria-current=${R.tab === k ? "page" : undefined} onClick=${() => tab(k)}><${Icon} n=${k} />${l}${n > 0 && html`<b aria-label=${`${n}品`}>${n}</b>`}</button>`;
  return html`<nav class="nav" aria-label="メニュー">${t("stock", "在庫")}${t("shop", "買い物", left)}<button class="add" onClick=${() => open("add")}><${Icon} n="plus" s=${25} />入れる</button>${t("recipe", "レシピ")}${t("log", "記録")}</nav>`;
}
const Paper = ({ children }) => html`<div class="steel" /><div class="page" style="padding-top:calc(var(--top) + 46px)"><div class="sheetpaper"><span class="mag" style="left:34px" /><span class="mag" style="right:30px;background-position:100% 0" /><div class="stack" style="padding:6px 0 18px;--field:rgba(255,255,255,.55);--calm:var(--sub);--ink:var(--pink);--line:var(--pline)">${children}</div></div></div>`;
function Login() {
  const [mail, setMail] = useState(""), [pw, setPw] = useState("");
  return html`<${Paper}><h1 class="hand" style="font-size:26px;line-height:1.4">食品管理</h1><p class="small">家計簿と同じメールアドレスとパスワードで入れます。</p><form class="stack" onSubmit=${(e) => { e.preventDefault(); run("ログインしています", () => act.login(mail, pw)); }}><input class="field" type="email" name="email" placeholder="メールアドレス" autocomplete="username" required value=${mail} onInput=${(e) => setMail(e.target.value)} /><input class="field" type="password" name="password" placeholder="パスワード" autocomplete="current-password" required value=${pw} onInput=${(e) => setPw(e.target.value)} /><button class="cta">ログイン</button></form></${Paper}>`;
}
function First() {
  const [name, setName] = useState(""), [code, setCode] = useState("");
  return html`<${Paper}><h1 class="hand" style="font-size:24px;line-height:1.4">冷蔵庫を用意しましょう</h1><p class="small">2人で使うときは、片方が作り、もう片方が招待コードで参加します。</p><${NewFridge} ...${{ name, setName, code, setCode }} /><button class="link" onClick=${act.logout}>別のアカウントで入り直す</button></${Paper}>`;
}
function App() {
  const [, tick] = useState(0), night = isNight(), [net, setNet] = useState(navigator.onLine), body = S.user && S.fridges && S.me, f = body && current();
  useEffect(() => { const again = () => tick((n) => n + 1), off = onChange(again); again(); return off; }, []); // 登録する前に届いた変化も拾う
  useEffect(() => { const h = () => setNet(navigator.onLine); addEventListener("online", h); addEventListener("offline", h); return () => { removeEventListener("online", h); removeEventListener("offline", h); }; }, []);
  // 日付が変わったら「あと何日」を数え直す
  useEffect(() => { const h = () => document.visibilityState === "visible" && tick((n) => n + 1); document.addEventListener("visibilitychange", h); return () => document.removeEventListener("visibilitychange", h); }, []);
  useEffect(() => { document.documentElement.classList.toggle("night", night); document.querySelector("meta[name=theme-color]").content = night ? "#2A3136" : "#FFFFFF"; }, [night]);
  useEffect(topEdge); useEffect(() => { addEventListener("scroll", topEdge, { passive: true }); return () => removeEventListener("scroll", topEdge); }, []);
  const locked = R.stack.length > 0 || S.busy; useEffect(() => { document.body.style.overflow = locked ? "hidden" : ""; }, [!!locked]);
  const T = TAB[R.tab];
  const cooking = R.stack.some((l) => l.name === "cook"), room = cooking ? 0 : timerCount() * 66; // 動いているタイマーの分だけ、下のボタンを上げる
  return html`<div class=${`app ${night ? "night" : ""}`} style=${`--tm:${room}px`}><div class="cover" />
    ${S.user === null ? html`<${Login} />` : !body ? html`<div class="steel" />` : !f ? html`<${First} />` : html`${!net && html`<div class="netoff">圏外です。書いた内容は、つながったときに送ります</div>`}<${T} key=${`${R.tab}-${f.id}`} night=${night} /><${Nav} />
      ${R.stack.map(({ name, props, k }) => { const L = LAYER[name]; return html`<${L} key=${k} ...${props} night=${night} />`; })}${!cooking && html`<${Timers} cls=${`float ${R.stack.length ? "low" : ""}`} />`}`}
    ${S.toast && html`<div class=${`toast ${R.stack.length || R.tab === "shop" ? "high" : ""}`} role="status" key=${S.toast.at}><span class="grow">${S.toast.msg}</span>${S.toast.undo && html`<button onClick=${() => { const u = S.toast.undo; hush(); u(); }}>元に戻す</button>`}</div>`}
    ${S.busy && html`<div class="wait" role="status"><div class="pics">${["牛乳", "にんじん", "卵"].map((n) => html`<${Food} name=${n} w=${64} />`)}</div>${S.busy}</div>`}</div>`;
}
render(html`<${App} />`, document.getElementById("app"));

// 圏外でも開けるようにする。新しい版が届いたら、何も開いていないときだけ読み込み直す（アプリ版は同梱のファイルで動く）
if (!native && "serviceWorker" in navigator && isSecureContext && location.hostname !== "127.0.0.1") {
  const had = !!navigator.serviceWorker.controller; let done = false;
  navigator.serviceWorker.register("firebase-messaging-sw.js").catch((e) => console.warn("sw", e));
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (!had || done) return; done = true; if (!R.stack.length && !S.busy && performance.now() < 15000) location.reload(); else say("新しい版になりました。次に開いたときに切り替わります"); });
}
