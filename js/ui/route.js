// 画面の重なり。スマホの「戻る」で1枚ずつ閉じられるように履歴と合わせる
import { emit } from "../store.js";

export const R = { tab: "stock", stack: [] };
let n = 0;
history.replaceState({ d: 0 }, "");
export function open(name, props = {}) { R.stack = [...R.stack, { name, props, k: ++n }]; history.pushState({ d: R.stack.length }, ""); emit(); }
/** 今の板を別の板に取りかえる（戻るの回数を増やさない） */
export function swap(name, props = {}) { if (!R.stack.length) return open(name, props); R.stack = [...R.stack.slice(0, -1), { name, props, k: ++n }]; emit(); }
export function close(times = 1) { if (R.stack.length) history.go(-Math.min(times, R.stack.length)); }
export const closeAll = () => close(R.stack.length);
export function tab(t) { R.tab = t; closeAll(); scrollTo(0, 0); emit(); }
addEventListener("popstate", (e) => { R.stack = R.stack.slice(0, e.state?.d ?? 0); emit(); });
