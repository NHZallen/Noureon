# 架構重整計劃書（2026-12-04）

**要求（Allen）：** 照「重新審視整個技術方案」裡建議的順序做，先寫計劃書，再直接做。

## 1. 原則

1. **不重寫，只做可以逐步驗證的切片。** 每一步都要 `npm test`、`lint`、`build`、`check:*`、`perf:check` 全過，沒有行為改變（除非是修漏洞）。
2. **一個階段一個 commit 群，推到 `staging`；`main` 不動。**
3. **做得到的做完，做不到的寫清楚為什麼。** 需要 Allen 的機器、帳號或產品決定的，只寫設計，不假裝做了。
4. **不碰同步合併規則、加密、金鑰的語意。**
5. 不加進行時（runtime）依賴；新的開發依賴只有 `typescript`（只用來檢查型別，不進建置）。

## 2. 階段、這次做到哪裡、怎樣算完成

| 階段 | 內容 | 這次做到的範圍 | 完成條件 |
| --- | --- | --- | --- |
| P0 | CI 補洞 | `ci.yml` 加 `check:server`、`check:types`、`check:tests` | CI 步驟與本機一致 |
| P1 | 觀測 | `server/metrics.js`：每個路由的請求數、狀態碼、耗時分佈、未接住的錯誤計數；`/metricsz`（要 `METRICS_TOKEN`，沒設就關閉）；`unhandledRejection`／`uncaughtException` 只記錄不當掉 | 有測試；沒設金鑰時 `/metricsz` 回 404；記錄裡沒有任何請求內容、金鑰或使用者資料 |
| P2 | 協定單一來源 | 加 `typescript`，`tsconfig.json` 對一份清單內的檔案開 `checkJs`；`schema.js`（零依賴的小驗證器，同時產生 JSDoc 型別）；把 `server/app.js` 裡手寫的小路由請求驗證改用它 | `npm run check:types` 過；被改的路由行為與錯誤碼不變（舊測試全過）；`run-spec.js`（723 行）**這次不遷移**，列為 P2b |
| P3 | 分層 | `check:server` 加一條只准減少的「棘輪」：伺服器經由 import 到達的 `src/app/ui/` 與 `src/app/runtime/{shell,features}/` 模組數不得增加；把回覆紀錄格式 `sandbox-run-block.js` 從 `ui/sandbox/` 搬到中性位置 | 棘輪數字記錄在檔案裡；搬移後全部測試過；其餘 70 個 UI 模組（檔案產生器、看圖檢查）**列為 P3b**，不在這次搬 |
| P4 | 控制平面與不可信執行環境分離、伺服器狀態進資料庫 | **只寫設計，不做。** 需要第二台機器、資料庫遷移與正式環境操作，由 Allen 決定 | 設計文件寫在本檔第 4 節 |
| P5 | 自動跳脫的模板層 | `src/app/ui/dom/safe-html.js`（標籤模板，插值預設跳脫）；以對話搜尋結果列表做試點 | 有測試證明 `<script>`、`"` 等被跳脫；舊的搜尋行為測試全過 |
| P6 | 測試 | `check:tests`：統計「讀原始碼文字再做正規表示式斷言」的測試，只准減少；把搜尋相關的原始碼文字斷言改成行為測試 | 棘輪數字記錄在檔案裡 |

## 3. 不做的事（以及原因）

- 不把整個專案改成 TypeScript：先讓 `checkJs` 管住協定與共用模組，擴大範圍是 P2c。
- 不換 UI 框架：P5 只提供一個安全的模板函式，新畫面和被修改到的畫面逐步使用。
- 不開 mutation testing 進 CI：太慢；`test:mutation` 保持手動。
- 不改 `run-spec.js`、不搬 70 個 UI 模組、不動基礎設施：見各階段欄位。

## 4. P4 設計（2026-12-04 更正：只靠租約不夠）

**問題：** API、Python 沙盒主機、瀏覽器主機和 Coolify 在同一台 Contabo VPS；伺服器把進行中的回覆放在記憶體裡，只能單一實例。

**第一版計劃說「用資料庫租約決定誰在跑」，那是不夠的。** 讀完 `server/` 裡的記憶體狀態後，真正擋住多實例的不是「誰在跑」，而是**請求要送到正在跑的那個實例**：

| 記憶體裡的東西 | 在哪 | 為什麼擋住多實例 |
| --- | --- | --- |
| 進行中的回覆表 `active`、旁觀者 `watchers` | `runs.js` | `stop`、`steer`、`pause`、`start`、`/stream` 都要找到這一份 |
| 等人回答的詢問 `pending`（網站、憑證、連接器、圖片、瀏覽器） | `mcp/ask.js`、`image-ask.js`、`browser-ask.js`、`executor.js` | `/v1/runs/:id/net`、`/credential`、`/connector`、`/image`、`/browser` 的答案要送到正在等的那個實例 |
| 瀏覽器工作階段 | `browser-sessions.js` | 一個人的瀏覽器綁在一個實例上 |
| 沙盒工作階段、連接器用戶端、研究的控制 | `executor.js`、`research.js` | 同上 |
| 速率限制、歷史索引快取、權杖快取 | `rate-limit.js`、`memory-history.js`、`auth.js` | 只是變得不精確（每個實例各算各的），不會壞 |

所以兩個實例前面的負載平衡，必須讓同一個回覆的所有請求到同一個實例。可選的做法：

1. **回覆編號決定實例（建議）：** 資料表 `server_runs` 加 `owner_instance`（建立回覆時寫入）；實例收到 `/v1/runs/:id/*` 而自己不是主人時，用內網位址轉送給主人（位址由實例啟動時登記在一張表）。優點：不需要改負載平衡；缺點：多一跳，轉送要小心串流。
2. **負載平衡用路徑雜湊：** 把 `:id` 雜湊後選實例。Traefik 沒有現成的「路徑片段雜湊」，要寫中介層；實例增減時會重新分配而打斷進行中的回覆。
3. **用資料庫當信箱：** `stop`、`steer`、答案都寫進表，主人實例輪詢或 `LISTEN`。最乾淨，但每個即時的請求多 100 到 500 毫秒，而且改動遍及每個路由。

**沙盒與瀏覽器主機分開，程式已經支援，是營運動作，不是程式改動：** `SANDBOX_RUNNER_URL`/`SANDBOX_RUNNER_TOKEN` 與 `BROWSER_HOSTS`/`BROWSER_HOST_SECRET` 都是環境變數，主機本來就用簽章與位址白名單。要做的是：另一台機器（另一個供應商帳號更好）裝 `sandbox-host/`、`browser-host/`，防火牆只放 API 的固定位址，換環境變數，重新部署。

**這次做的：** 只有 `/healthz` 與日誌裡的實例名稱（`instance`，啟動時隨機產生）。沒有碰回覆的路由。

**需要 Allen 決定：** 要不要真的跑兩個以上的實例（現在大約 2 人使用，單實例加自動重啟與接續已經夠用）；若要，選上面哪一種；第二台機器的預算；先在測試專案演練。

**風險：** 轉送或信箱做錯，會讓進行中的回覆收不到停止或答案；這類錯誤單元測試抓不到，必須在測試站用兩個真的實例演練。所以我沒有在沒有測試站的情況下動它。

## 5. 結果（2026-12-04，在 `staging`）

| 階段 | 做了什麼 | 證據 |
| --- | --- | --- |
| P0 | `ci.yml` 加了 `check:server`、`check:types`、`check:tests`（`check:server` 以前沒有在 CI 跑，伺服器與共用模組的邊界檢查等於沒有守） | 本機三個都過 |
| P1 | `server/metrics.js`：請求數（路由形狀＋狀態類別）、耗時分佈（9 個桶）、沒被接住的錯誤；`/metricsz`（`METRICS_TOKEN` 至少 24 字元，沒設就是 404，比對用 timing-safe）；標籤最多 400 組，超過算在 `noureon_metrics_dropped_series_total`；`main.js` 接住 `unhandledRejection`（記名字與代碼，不記訊息，程序不結束）和 `uncaughtException`（記錄後結束，讓主機重啟並接續回覆） | `tests/server/server-metrics.test.js` |
| P2 | `typescript` 加進開發依賴；`tsconfig.json` 對 `server/` 與它 import 到的 183 個共用模組做 `checkJs`；**`check:types` 是棘輪**：目前 708 個型別錯誤（多數是 `log = () => {}` 這種預設值被推成零個參數）記在 `scripts/types-baseline.json`，每個檔案只能減少，新檔案從 0 開始；`src/app/runtime/utils/schema.js`（零依賴的結構描述，同一份描述產生檢查和型別）；`server/route-bodies.js` 用它取代 5 個回答路由（net、credential、connector、image、council member）手寫的驗證，行為與錯誤碼不變 | `tests/edge/schema.test.js`、`tests/check-types.test.js`、`tests/server/*`（714 項全過） |
| P3 | `check:server` 加棘輪：伺服器經 import 到達的 `src/app/ui/` 與 `src/app/runtime/{shell,features}/` 模組記在 `scripts/server-layering-baseline.json`，只准減少；回覆紀錄格式（`sandbox-run-block`、`citation-model`、`run-sources`、`site-icon`）搬到中性的 `src/shared/run-record/`，81 個降到 77；新工具 `scripts/move-module.mjs` 搬模組並修正所有 import 與路徑字串（74 個檔案的 import 自動改好） | 全部 5870 項測試過、build、lint、check:* 過 |
| P5 | `src/app/ui/dom/safe-html.js`：`html` 標籤模板，所有插值預設跳脫（引號屬性與文字內容都安全），要放標記必須明說 `raw()`；試點：對話搜尋的結果列表、最近對話、錯誤訊息改用它 | `tests/safe-html.test.js` |
| P6 | `scripts/check-tests.mjs`：數「讀原始碼文字再用正規表示式斷言」的測試行（143 行、103 個檔案），只准減少；`search-results-escaping.test.js`（7 條對原始碼文字的斷言，改了寫法就會失敗）換成 3 個行為測試：把 `<img onerror>`、`<script>` 放進標題、訊息和錯誤訊息，檢查畫出來的標記裡沒有它們的標籤 | 142 行、102 個檔案 |
| P4 | 只有設計（第 4 節），沒有做 | — |

### 第二輪（同一天，「都做」）

| 項目 | 做了什麼 | 證據 |
| --- | --- | --- |
| P2b | `schema.js` 加了 `custom`、`listOf`、`reportTo`；`run-spec.js` 裡**自成一體**的檢查（council／翻譯用的模型、圖片模型、看圖檢查的來源、圖片設定的 14 個欄位）改用結構描述，錯誤的路徑與數目不變。**欄位之間有條件的部分（金鑰要不要、`kind` 的組合、`tools` 的相依）刻意留著**：它們是規則，不是形狀，硬轉只會把規則藏進 `custom` | `tests/server/run-spec*.test.js` 全過；`run-spec.js` 型別錯誤 7 個 → 3 個 |
| P3b | 伺服器到達的畫面層與 shell 模組 81 → **27**。搬到 `src/shared/`：檔案設計／看圖檢查／產生器 36 個（`src/shared/files/`）、Office 讀檔器 8 個（`src/shared/sandbox/`）、圖表、引用編號、理事會紀錄、模型分組、研究歷史、回覆紀錄。**建置結果逐檔比對：除了一個字型路徑字串短了 75 位元組，所有檔案大小與數目一樣；CSS 一樣**。搬的過程發現兩個工具漏洞並修了：`import.meta.glob` 的相對路徑（第一次搬移讓所有字型從建置裡消失）、整個目錄一起搬會把只屬於畫面的檔案（看圖檢查的進度畫面、設計挑選器）也帶進 `shared/` | 5878 項測試、build、`check:sizes` 過 |
| P5 | `npm run check:html`（`scripts/check-html.mjs`）：把帶值的模板字串交給 `innerHTML` 的地方記下來（59 處、40 個檔案），只准減少；CI 與 AGENTS.md 都加了 | `tests/check-html.test.js` |
| P4 | **更正了設計**（第 4 節）：只靠租約不夠，真正擋住多實例的是記憶體裡的回覆表、等人回答的詢問和瀏覽器工作階段，請求必須送到正在跑的那個實例。沙盒與瀏覽器主機分開是環境變數與營運動作，程式已經支援。程式只加了 `/healthz` 和日誌裡的 `instance` | `tests/server/server-metrics.test.js` |

### 沒做到的事（照實寫）

- **多實例沒做。** 見第 4 節：要先決定轉送的方式，而且必須在測試站用兩個真的實例演練；沒有測試站就動回覆的路由，會讓進行中的回覆收不到停止或答案，所以不做。
- **`run-spec.js` 欄位間的規則沒有轉成結構描述**（原因見上）。
- **伺服器仍到達 27 個畫面層／shell 模組**：`runtime/features`（5）與 `runtime/shell`（5）有專屬的建置分塊規則（`model-registry`、`council-runtime-texts` 等），搬了會改變啟動時載入的檔案；`ui/files` 的卡片核心（7）與 `office-text`（8）在急切載入的分塊裡，`previews`（2）是頁面預覽。這些要連同 `vite.config.js` 的分塊規則一起改，並量啟動時間，不能只搬檔案。
- **`innerHTML` 的 240 多處只是被計數，沒有被改**；`check:html` 只攔新增。它只看賦值的模板字串（含巢狀反引號的會被低估），不是完整的 XSS 掃描。
- 型別檢查仍是 `strictNullChecks` 關閉（708 個；開了 1709 個）。
- 觀測沒有接外部服務（要 Allen 選 Prometheus、Grafana 或 Sentry）。
- **tag**（`v20.1.0`、`v20.0.0`）這個環境推不了，沒有推。

### Allen 的決定（2026-12-04）

三件要決定的事都**不做**：不跑兩個以上的實例（P4 的轉送設計不實作，單實例加自動重啟與接續繼續用）、不接外部觀測服務、不設 `METRICS_TOKEN`（`/metricsz` 保持關閉，沒設就是 404）。P4 與觀測就此結束；第 4 節的設計留作之後需要時的參考。
