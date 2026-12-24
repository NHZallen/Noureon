# 智慧介面原型（NOU-257）

只是原型，沒有接進產品，也不會上線。模型在回答裡寫小程式，由我們的積木畫出來。

- `ui.js`、`blocks.js`（和同名的 css）：積木。`prelude.js`：跑在關起來的房間（QuickJS）裡的那一半。`compile.mjs`：把模型寫的內容變成程式。`icons.js`：Lucide 圖示（ISC 授權）。
- `probe/guide.md`、`probe/when.json`：給模型的說明，以及「預設／簡潔」各一段。
- `probe/ask.mjs` 問模型、`check.mjs` 顯示前的檢查（名字、執行、全部按過一遍）、`repair.mjs` 壞了請模型修一次、`monkey.mjs` 長時間亂按、`names.mjs` 找沒宣告的名字、`parts.mjs` 從回答裡取出小程式並把拆開寫的接起來。
- `blocks.test.cjs`、`use.cjs`、`apps.monkey.cjs`：真的瀏覽器裡的操作測試。

腳本裡的路徑是在暫存資料夾跑的寫法，搬進產品時會重寫。
