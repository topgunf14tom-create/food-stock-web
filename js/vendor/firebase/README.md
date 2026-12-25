Firebase JS SDK 12.19.0（Apache-2.0、npm の firebase パッケージと同じ中身）。`https://www.gstatic.com/firebasejs/…/firebase-app.js` の読み込み先だけ `./firebase-app.js` に変えてある。圏外でも、開いたその日から動くように手元に置いている。
版を上げるときは6つのファイルをまとめて入れ替え、firebase-messaging-sw.js の importScripts の版もそろえる。
