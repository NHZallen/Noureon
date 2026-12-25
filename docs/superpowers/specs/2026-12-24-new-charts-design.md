# 新圖表（NOU-255、NOU-256）

2026-12-24。Allen 看過草圖後決定：19 種全部做；能手動調數據、能拉動的不做（之後另外做）；顏色照 Noureon 原本的；不要左邊色條。

## 1. 為什麼

原本 18 種圖回答不了很多常見的問題（差多少、名次怎麼變、哪裡最多、哪一天最多、花了多久），而且：

- 長條圖外框和長條同名（`ac-chart-bar`），`opacity: 0.86` 套兩次，強調色 `#f7cf5a` 變成 `#bea14a`。
- 兩組以上的資料只畫第一組；負數長條看不到。
- 面積、氣泡、熱力、漏斗、桑基、甘特、箱型把強調色混進底色，深色主題的黃色都變土色。
- 手機上的字只有約 7px，圖上下約三成五是空的；刻度是 53.82 這種數字；縱軸標題跑到圖外；`"1,200"` 會讓整張圖退回程式碼。

以上都修了。

## 2. 樣式規則（新舊圖都一樣）

- 重點用設定裡的強調色**原色**：不調透明度、不混灰（混了深色底，黃色會變土色）。其他用文字色調出來的灰階。測試會檢查這條（`tests/ui/charts/extended-charts.test.js`）。
- 要分辨好幾類時用原本的六色。
- 強調色上的字用 `--button-primary-text`；六色上的字用 `--paper-text`。
- 沒有左邊色條、沒有卡片底色；圖例是圓點。字重只有 400 和 500。
- 圖上的字在手機約 12px 以上：新圖在手機畫在寬 340 的圖裡；回答比較寬時照那個寬度重畫（字一樣大，圖撐滿，`extended/kit.js` 的 `drawFor`，2026-12-25）；舊圖在手機用自己的尺寸（400×300，`NARROW_PICTURE`）。
- 圖只能看，不能改數據：沒有輸入框、沒有拉桿。點和滑只換看法或顯示數字。

## 3. 種類

| `type` | 用途 | 資料 |
|---|---|---|
| `dumbbell` 啞鈴圖 | 兩個時間點的差距 | `from`、`to`，`fromLabel`、`toLabel` |
| `slope` 斜率圖 | 少數項目誰升誰降 | 同上 |
| `bump` 排名圖 | 名次的變化 | `series` 加每列的名次（給數量也可以，會換成名次） |
| `forecast` 預測範圍圖 | 之後大約落在哪 | 未來的列有 `low`、`high` |
| `bullet` 目標圖 | 實際和目標 | `value`、`target` |
| `tilemap` 格子地圖 | 每個地區一個值 | `map`：taiwan、us、france、spain、russia；其他地方每列給 `col`、`row` |
| `clock` 時鐘圖 | 會循環的時間 | 依順序的 `label`、`value` |
| `calendar` 日曆圖 | 每天一個值，最多 400 天 | `start` 加 `values`，或 `date`、`value` |
| `beeswarm` 蜂群圖 | 每一個值都看得到 | `values` 是一串數字 |
| `likert` 左右對比圖 | 問卷從差到好 | `series` 有 `side` |
| `timeline` 時間軸 | 事件和中間隔多久 | `date` 可以是年、月或日 |
| `smallMultiples` 小圖並排 | 超過三條線 | 和折線圖一樣的 `series` |
| `proportional` 等比例圖 | 大幾倍 | `measure: "diameter"` 時照寬度，否則照面積 |
| `breakdown` 切換看法 | 同一份資料看大小、占比、堆疊 | `label`、`value` |
| `story` 一步一步講 | 長的線分段講 | `steps`：`from`、`to`、`text` |
| `readout` 滑動讀數 | 很多天的一個值 | `label`、`value` |
| `linked` 圖文連動 | 點句子裡的字，長條會亮 | `text` 裡寫 `[[週末\|六,日]]` |
| `miniTable` 表格帶小圖 | 每個項目好幾件事 | `columns` 的 `kind`：text、bar、spark、change、number |
| 行內小圖 | 句子裡的一條小線 | 行內程式碼 `` `spark:6.2,6.5,7.1` `` |

折線、面積、長條也可以有多組（`series`），值可以小於零。

`title` 用幾個字說資料清楚顯示的事，不超過數字能證明的；`description` 寫量的是什麼和單位（給模型的說明裡有）。

## 4. 程式

- 格式：`src/shared/charts/chart-schema-extended.js`（每種一個函式，寬進嚴出）、`chart-series.js`（多組資料的各種寫法）、`tile-maps.js`。伺服器也用。
- 畫法：`src/app/ui/charts/extended/`：`kit.js`（共用）、`changes.js`、`places.js`、`presenting.js`、`index.js`（種類表和觸碰）、`spark.js`。第一張新圖出現時才載入。
- 樣式：`src/styles/charts-extended.css`，由 `charts.css` 帶入。
- 要加一種新圖：在 `EXTENDED_CHARTS`、`index.js` 的 `CHARTS`、模型說明（`chart-selection-policy.js`）和測試的範例各加一項；少一項測試會說。
- 下載成檔案：只有在頁面上才有意義的種類換成普通的圖（`plainChart`：切換看法變圓環圖，分段講和滑動讀數變折線圖）；表格帶小圖在 Word、PDF 是表格，在簡報是長條圖。

## 5. 沒做的

- 能手動調數據、能拉動的圖（Allen 之後要另外做）。
- 給模型的說明從約 2,200 字元變成約 3,500 字元，只在訊息看起來需要圖表時才附上。
- 模型實際會不會選對新圖，要在測試站用真的對話看。
