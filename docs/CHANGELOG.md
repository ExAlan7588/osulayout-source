# 更新紀錄維護

目前版本為 **1.0**。網站頂部的「更新紀錄」會開啟版本紀錄視窗，首頁與編輯畫面都能使用。

- 版本內容與排版位於 `index.html` 的 `#changelogDialog`。新增版本時，將新的 `.release-entry` 放在舊紀錄之前，保留原有版本號；把 `data-changelog-current` 和「目前版本」標籤移到最新版本。導覽列的版本號會從此標記讀取。
- 中英文案位於 `js/changelog.js` 的 `messages.zh` 與 `messages.en`；HTML 的 `data-changelog-text` 對應相同的文案鍵。新增內容時同時補齊兩種語言。
- 模組讀取 `<html lang>`，在語言變更時立即更新標題、版本說明、導覽按鈕及無障礙標籤。目前支援中文與英文的語言標記，例如 `zh-Hant`、`zh-TW`、`en`、`en-US`。不另外儲存語言選擇。
- 樣式位於 `css/changelog.css`，開關行為位於 `js/changelog.js`；不依賴 `app.js`。

全站翻譯工具應保留 `data-changelog-*` 屬性，並從自動中文字串抽取與替換中排除 `js/changelog.js`，因為此檔已包含明確的雙語字典。
