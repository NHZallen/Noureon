# 語音輸入（輸入欄的麥克風）

2026-12-25。依 Allen 傳的 ChatGPT iPhone 錄影做。

## 樣子

- 麥克風在送出鈕左邊；輸入框空白、沒有東西可送時只剩麥克風。回覆中仍有停止鈕。沒有金鑰或封存對話時不顯示麥克風。
- 按下後整條輸入欄收成一列：✕、波形、■、↑。桌面與手機相同；附件與引用文字仍留在上方。
- ■：停止，轉成文字放在游標處（沒有游標就接在原文後面）。↑：停止、轉文字、直接送出（回覆中就照引導／排隊設定）。✕：丟掉。
- 轉文字時中間寫「轉錄中」，■ 的位置轉圈。失敗、沒聽到聲音時跳提示，輸入欄回到原樣。
- 鍵盤：錄音前是開著就維持開著（輸入框留在原位只是看不見）。電腦上 Esc 取消、Enter 送出。

## 做法

- `src/app/ui/voice/`：`mic-capture.js`（getUserMedia + AudioWorklet，`public/voice-capture-worklet.js`，CSP 只允許自己網站的檔案）、`voice-audio.js`（16 kHz mono WAV、超過一分鐘在安靜處分段、沒有聲音就不送，避免模型憑空編字）、`voice-text.js`、`voice-wave.js`、`voice-input.js`。
- 轉文字沿用「語音轉文字」的供應商（`page-transcription.js` 的 `dictation()`）：OpenRouter Whisper large v3、Gemini，或這台裝置上的 Whisper。第一次按麥克風先問過；`speechToText.dictationAt` / `dictationProvider` 記住，換成別家供應商會再問。已經開過附件語音轉文字的不再問。
- 繁體中文介面、轉出來是簡體字時，在裝置上用 OpenCC（cn→tw，臺→台）換成繁體；約 1 MB 的字典只在需要時下載（`vendor-opencc`，自己的體積預算）。只換字，不換詞。
- 版面：麥克風和送出鈕共用格線的 `submit` 區，所以單行、多行、有附件、瀏覽器窄欄的版面都不用另外排。

## 還沒在真機上驗的

iPhone 上的收音、鍵盤在錄音時的行為、切到別的 App 再回來，以及真的供應商對繁體中文的辨識品質。自動測試用 Chromium 的假麥克風。
