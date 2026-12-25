// 圏外でも開けるようにする係と、ウェブ通知の受け取り（GitHub Actions の毎時ジョブから FCM で届く）
const VERSION = "d68778151d48";
const SHELL = ["index.html","shelf_life.json","manifest.webmanifest","css/app.css","js/app.js","js/config.js","js/core.js","js/core3.js","js/pictures.js","js/store.js","js/ui/cook.js","js/ui/log.js","js/ui/parts.js","js/ui/recipe.js","js/ui/route.js","js/ui/settings.js","js/ui/shop.js","js/ui/stock.js","js/vendor/firebase/firebase-ai.js","js/vendor/firebase/firebase-app-check.js","js/vendor/firebase/firebase-app-compat.js","js/vendor/firebase/firebase-app.js","js/vendor/firebase/firebase-auth.js","js/vendor/firebase/firebase-firestore.js","js/vendor/firebase/firebase-messaging-compat.js","js/vendor/firebase/firebase-messaging.js","js/vendor/htm-preact.js","icons/icon-180.png","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable.png","img/p/lamp0.webp","img/p/lamp1.webp","img/p/magnets.webp","img/p/mid-n.webp","img/p/mid.webp","img/p/steel-n.webp","img/p/steel.webp","img/p/table.webp","img/p/top-n.webp","img/p/top.webp"];
const PICS = "pics-3ffe552c";
const KEEP = `app-${VERSION}`, LIB = "font-1";
// 通知が使えないブラウザ（iPhone の Safari のタブなど）では、ここが失敗しても圏外の係だけ動かす
try {
  importScripts("js/vendor/firebase/firebase-app-compat.js", "js/vendor/firebase/firebase-messaging-compat.js");
  firebase.initializeApp({ apiKey: "AIzaSyALc8DxVK6c8Nvi9mJKz2DQl_oYt2PzbPU", authDomain: "kakeibo-80efa.firebaseapp.com", projectId: "kakeibo-80efa", messagingSenderId: "412249164963", appId: "1:412249164963:web:11e154258e9b1dfb040316" });
  firebase.messaging().onBackgroundMessage((p) => {
    const d = p.data || {};
    self.registration.showNotification(d.title || "食品管理", { body: d.body || "", icon: "icons/icon-192.png", data: { fid: d.fid || "" } });
  });
} catch (e) { console.warn("通知は使えません", e); }
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = "./?fid=" + encodeURIComponent(e.notification.data?.fid || "");
  e.waitUntil(clients.matchAll({ type: "window" }).then((ws) => (ws[0] ? ws[0].navigate(url).then((w) => w.focus()) : clients.openWindow(url))));
});

// 画面のファイルは1つの版としてまとめて置き、まとめて入れ替える（新旧が混ざらない）
self.addEventListener("install", (e) => { e.waitUntil(caches.open(KEEP).then((c) => c.addAll(SHELL.map((f) => new Request(f, { cache: "no-cache" })))).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => /^(app|pics|lib|font)-/.test(k) && ![KEEP, PICS, LIB].includes(k)).map((k) => caches.delete(k)))).then(() => clients.claim())); });
const first = async (name, req) => { const c = await caches.open(name), hit = await c.match(req, { ignoreVary: true }); if (hit) return hit; const r = await fetch(req); if (r.ok) c.put(req, r.clone()); return r; };
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url), here = new URL("./", self.registration.scope);
  if (e.request.method !== "GET") return;
  if (u.origin === here.origin && u.pathname.startsWith(here.pathname)) {
    const f = u.pathname.slice(here.pathname.length) || "index.html";
    if (SHELL.includes(f)) e.respondWith(caches.open(KEEP).then((c) => c.match(f)).then((r) => r || fetch(e.request)));
    else if (/^img\/(f|d)\//.test(f)) e.respondWith(first(PICS, e.request));
    return;
  }
  // 文字の形
  if (/^https:\/\/fonts\.(gstatic|googleapis)\.com\//.test(u.href)) e.respondWith(first(LIB, e.request));
});
