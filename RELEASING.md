# 發布流程

本文件記錄 Noureon 的版本與發布規則。決策背景見 Vault 的《2026-07-20 語意化版本、持續部署與明確發布》。

## 語意化版本

產品版本使用三段式 `主版本.次版本.修訂版本`。

| 段位 | 何時遞增 |
|---|---|
| 主版本 | 不向下相容的產品、資料或公開介面變更，或明確的大型里程碑 |
| 次版本 | 向下相容的新功能或重要能力改善 |
| 修訂版本 | Bug、安全、小型體驗修正，或不改變產品能力的內部整理 |

## 持續部署不等於正式發布

`main` 每次推送都會由 Vercel 自動部署到 `noureon.com`。**自動部署不構成正式版本發布。**

**測試環境（設定好之後）：** 日常改動先推 `staging` 分支，部署到 `staging.noureon.com`（伺服器 `api-staging.noureon.com`、資料庫另一個 Supabase 專案）；試過、owner 說「上線」，才把 `staging` 合併到 `main`。設定步驟與規則見 `docs/superpowers/specs/2026-10-11-staging-design.md`。

因此正式網站可能包含尚未形成新版本的小型修改，這是預期行為。

## 版本來源

`src/data/version.js` 的 `PRODUCT_VERSION` 是唯一產品版本來源。以下必須與它一致，由 `npm run check:version` 在 CI 強制：

- `package.json` 的 `version`
- `package-lock.json` 的兩處 `version`
- `src/data/update-logs/entries.js` 最新一筆的 `version`

介面顯示的版本號來自 `PRODUCT_VERSION`；語言檔的 `versionNumber` 只存放標籤文字，**不得再包含版本數字**（檢查腳本會擋下）。

### 分開管理的版本

以下各有獨立責任，不得與產品版本統一：

| 版本 | 位置 |
|---|---|
| PWA 快取版本 | 建置時自動產生（`scripts/stamp-service-worker.mjs`），不用手動改 |
| 記憶資料格式 | `src/app/runtime/memory/memory-schema.js` |
| 記憶同步投影 | `src/app/runtime/memory/memory-sync-projection.js` |
| 雲端同步 schema | `src/app/sync/cloud-sync-v2-shadow.js` |

資料格式變更必須自帶版本、遷移、失敗與復原策略，**不能只靠遞增產品版本處理**。

## 正式發布檢查表

1. 更新 `src/data/version.js` 的 `PRODUCT_VERSION`。
2. 同步更新 `package.json`、`package-lock.json`。
3. 在 `src/data/update-logs/entries.js` 最前面加入新版本的使用者變更紀錄，並在 `en.js`、`fr.js`、`ru.js`、`es.js`（同一資料夾）加入同一版本的翻譯（見〈變更紀錄格式〉）。
4. 執行完整品質門檻：

   ```bash
   npm run build && npm test && npm run check:shell && npm run check:sizes && npm run check:version
   ```

5. 推送 `main`，等待 Vercel 部署完成。
6. 在正式網站核對本次變更與版本號顯示。
7. 建立並推送 Git 標籤：

   ```bash
   git tag v16.4.5 && git push origin v16.4.5
   ```

標籤格式為 `v<版本號>`，用來標示已知良好版本與回復參考。次版本（`x.y.0`）發布時一定要打標籤，標在該版本的發布提交上；只有修訂版本（`x.y.z`）的發布可以不打。

## 回復

回復前必須先確認舊版程式能安全讀取部署後已寫入的新資料。若期間有資料格式變更，單純回退程式並不安全。

## 變更紀錄格式

`src/data/update-logs/entries.js` 匯出 `updateLogEntries`，最新版本在陣列最前面。每筆為：

```js
{
  version: "16.4.5",
  date: "2026-01-15",
  content: [
    "<strong>標題</strong>",
    "<ul><li>項目</li></ul>"
  ]
}
```

編排規則（全檔一致，新條目照做）：

- 鍵不加引號，順序固定為 `version`、`date`、`content`。
- 字串一律使用 JSON 轉義的雙引號。
- 縮排為 2 空格。
- 新增條目採正式發布說明語氣，使用「發布說明」、「主要變更」與必要的「相容性」等明確段落；不使用表情符號、敬語式署名、對話式招呼或宣傳口號。
- 每項內容描述實際交付的功能、修正及影響範圍，避免「更棒」、「更貼心」等無法驗證的主觀形容。
- `tests/update-logs-data.test.js` 的 `UPDATE_LOGS_CONTENT_HASH` 釘住資料內容（`JSON.stringify` 後的 sha256）；純格式調整不會改變它，新增或修改條目才需要更新該常數與 `UPDATE_LOG_COUNT`。`tests/data-modules-compatibility.test.js` 的 `EXPECTED_UPDATE_LOG_COUNT` 也要一起改。

`content` 是原始 HTML 字串陣列，`entries.js` 的是繁體中文（原文）。其他語言在同一資料夾的 `en.js`、`fr.js`、`ru.js`、`es.js`，每個檔案是 `{ "版本": [翻譯後的字串陣列] }`；18.0.0 之前的版本放在 `older/` 裡的同名檔案（單一檔案太大），只有要看那些版本時才載入；新版本一律加在外層檔案最前面，外層快超過大小上限時把較舊的一段往 `older/` 移；每個有內容的版本都必須在四個檔案裡有翻譯，字串數量、HTML 標籤的種類與順序要與原文完全相同（`tests/update-logs-translations.test.js` 會檢查，缺一個就失敗）。新版本通知視窗依介面語言載入對應檔案，公開頁面 `/updates` 一次顯示五種語言。發布紀錄不得包含秘密、內部權杖或真實使用者資料。
