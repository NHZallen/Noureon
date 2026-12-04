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

## 4. P4 設計（只寫，不做）

**問題：** API、Python 沙盒主機、瀏覽器主機和 Coolify 在同一台 Contabo VPS；伺服器用記憶體保存進行中的回覆（`runs.js` 的 `active`）和速率限制，只能單一實例。

**目標：**
1. 沙盒與瀏覽器主機各自在獨立機器（甚至獨立供應商帳號），只開放給 API 的固定位址；一台出事不連累 API。
2. API 可以跑兩個以上實例。進行中的回覆由資料庫列的「租約」（`owner`、`lease_until`，每 20 秒續約）決定誰在跑；實例當掉後租約過期，另一個實例用現有的接續機制（`maxResumes`）接手。
3. 速率限制改為資料庫上的滑動視窗（一張表加一個函式），或每實例各自限額（接受上限變成實例數倍）。

**需要 Allen 決定：** 第二台機器的預算與位置；租約表的遷移先上測試專案再上正式專案；速率限制要精確還是接受近似。

**風險：** 租約續約失敗時，兩個實例可能同時寫同一則訊息；以現有的 `sequence`／`status` 條件更新擋住（訊息寫入已經是條件式）。需要在測試專案做雙實例的演練後才上正式環境。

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

### 沒做到的事（照實寫）

- **P2b：`run-spec.js`（723 行）還是手寫驗證。** 要換成結構描述，必須把每個欄位的規則照抄一遍並對照；這是一個獨立的、要小心的工作，不該夾在這次裡。
- **P3b：伺服器仍然到達 77 個畫面層／shell 模組**（主要是 53 個檔案產生器與看圖檢查用到的模組）。要真正抽成 `runner` 套件，這些要搬到中性位置；`move-module.mjs` 和棘輪就是為這件事做的，但搬的順序（哪些模組一起搬）要一個一個看。
- **P4 完全沒做**：需要第二台機器、資料庫遷移和 Allen 的決定。
- **P5 只改了一個畫面。** 其他 240 多處 `innerHTML` 沒動；新畫面和被改到的畫面用 `html` 就好。
- 型別檢查沒有開 `strictNullChecks`（開了是 1709 個錯誤，不是 708 個）；`Result` 的判別聯合型別因此在 `schema.js` 裡要自己轉一下。
- 觀測只做了伺服器端的計數；沒有接任何外部服務（Prometheus、Sentry），那要 Allen 決定用哪一個。
