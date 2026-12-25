Firebase JS SDK 12.19.0（Apache-2.0、npm の firebase パッケージと同じ中身）。`https://www.gstatic.com/firebasejs/…/firebase-app.js` の読み込み先だけ `./firebase-app.js` に変えてある。圏外でも、開いたその日から動くように手元に置いている。
`-compat` の2つは通知を受け取る係（firebase-messaging-sw.js）が使う。版を上げるときは8つのファイルをまとめて入れ替える。
