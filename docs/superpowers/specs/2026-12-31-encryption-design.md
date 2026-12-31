# 加密系統（2026-12-31，NOU-285，20.8.2 上線）

目標：改了同步密碼，舊的就真的沒用；伺服器的主金鑰隨時能換，換了什麼都不會壞；同步密碼更難猜。
討論、量測和驗證紀錄在 Linear NOU-285。這份只寫現在的做法和改這一塊時要守的規則。

## 1. 誰鎖什麼

| 東西 | 放哪 | 怎麼鎖 |
| --- | --- | --- |
| API 金鑰（同步用） | 雲端 `user_workspaces.sensitive_config` | 一把隨機的資料鑰匙；資料鑰匙由同步密碼（`vault_record`）和每把通行金鑰（`user_vault_recovery.slots`）各包一份。伺服器打不開 |
| API 金鑰（這台裝置） | 瀏覽器 | 裝置自己的鑰匙，或資料鑰匙（「保護這台裝置上的金鑰」開啟時） |
| 連接器登入、命令工具憑證、瀏覽器登入、排程與空間的金鑰 | 資料庫 | 伺服器的主金鑰，每個人、每一項各自算出一把 |

對話不做端對端加密：伺服器要讀得到，才能在頁面關掉後寫完回答、跑定時任務、搜尋和分享。

## 2. 改密碼就換鑰匙

- 變更或重設同步密碼、移除通行金鑰時，`src/app/sync/vault-renewal.js` 做一把新的資料鑰匙，把 API 金鑰重新鎖過，放進留下來的通行金鑰。
- 三樣用 `public.replace_sync_vault` 一次換完，有一樣不是頁面看到的樣子就全部不換。送出前先試開新的；雲端成功了才改裝置上的。
- `vault_record` 第 3 版：`id`（這份紀錄）、`keyId`（資料鑰匙的名字）、`after`（取代哪一份）、`previous`（以前的資料鑰匙，用新的鎖著，最多 20 把）。`guard_sync_vault` 不收沒說自己取代誰的紀錄，也不收替別把鑰匙鎖的金鑰（`sensitive_config.vault`）。
- 通行金鑰的 `box`（一組公開／私密鑰匙）讓新的資料鑰匙不用按通行金鑰就能放進去；`proof` 證明公開的那半是開得了保險庫的人放的。沒有 `box` 的舊資料，下次用到時補上。
- `guard_vault_slots`：新的或改過的通行金鑰資料要標明是哪把資料鑰匙；沒標的舊資料只要沒變就能留著。

## 3. 主金鑰

- `KEY_ENCRYPTION_KEY` 是現在的，`KEY_ENCRYPTION_KEY_PREVIOUS` 可以放好幾把舊的（逗號分開）。步驟在 `server/README.md` 的「更換主金鑰」。
- `server/key-reseal.js` 在背景把舊鎖換成新鎖（`public.server_reseal`，那一筆沒被改過才寫）。`/healthz` 的 `keys` 說還有幾筆舊的、幾筆打不開；`old` 歸零才能拿掉舊的主金鑰。
- 新增一種由伺服器保管的密文時，要加進 `server/key-reseal.js` 和 `server_reseal` 的清單。
- 網路圖片連結的簽章鑰匙獨立存在 `server_sealed_secrets`，換主金鑰後舊對話的圖片連結還是有效。

## 4. 同步密碼

- `src/app/sync/vault-password-key.js`：Argon2id，32 MiB、3 次，在 `vault-password-worker.js` 裡算；背景執行緒開不起來就由頁面自己算。程式庫（`hash-wasm`）只在輸入密碼時載入。
- 紀錄裡的 `memory`、`passes`、`iterations` 有上限，超過就不算。
- 舊的紀錄（PBKDF2）都還能開。輸入密碼解鎖後，在背景用同一把資料鑰匙重做一份（`strengthenVault`、`sameKey`），其他裝置和通行金鑰都不受影響。以後要調高成本，改 `passwordCost` 就會用同一條路自動升級。
- `src/app/sync/guessable-password.js`：太好猜的新密碼不收，只在裝置上檢查；解鎖時不檢查。

## 5. 改這一塊之後要跑

- `ROUNDS=600 SEED=<任意> node --test --test-force-exit tests/database/sync-vault-two-devices.test.js`（兩台裝置隨機操作）。
- `tests/database/sync-vault-replaced.test.js`、`tests/sync-vault-password-key.test.js`、`tests/server/key-reseal.test.js`。
- 回復到 20.8.1 或更早的版本前要小心：舊程式讀不懂第 3 版的紀錄。
