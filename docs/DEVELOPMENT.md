# 開發與部署指南

本文件給修改程式、架設公開站與維護版本的人。一般使用者請直接看[使用說明](../README.md)或開啟 [osu! Layout](https://osulayout.com/)。

[專案結構](#專案結構) · [本機開發](#本機開發) · [公開站部署](#公開站部署) · [版本與更新](#版本與更新) · [相關文件](#相關文件)

## 選擇執行方式

| 目的 | 入口 | 需要什麼 |
| --- | --- | --- |
| 使用線上工具 | [osulayout.com](https://osulayout.com/) | 瀏覽器；線上查詢需 osu! 登入 |
| 修改前端、離線編輯 | `index.html` | 瀏覽器 |
| 在本機查譜或匯入公開說明 | `server.js` | Node.js，無 npm 依賴、免登入 |
| 自行架設公開站 | `public-server.js` | Node.js 內建 SQLite、HTTPS 反向代理、自己的 osu! OAuth 應用程式 |

專案在 [package.json](../package.json) 宣告 Node.js `>=22.17.1`；依賴版本以 [package-lock.json](../package-lock.json) 為準。

## 專案結構

| 路徑 | 職責 |
| --- | --- |
| [index.html](../index.html) | 共用前端頁面與對話框 |
| [js/](../js/) | 編輯器、區塊、BBCode、草稿、翻譯及帳號介面 |
| [css/](../css/) | 編輯器、範本、預覽與對話框樣式 |
| [server.js](../server.js) | 僅供本機使用的公開譜面與官方圖片讀取 |
| [public-server.js](../public-server.js)／[backend/](../backend/) | 公開站入口、OAuth、工作階段、SQLite 配額、快取與管理功能 |
| [deploy/](../deploy/) | PM2 固定入口、網站初始化與 Caddy 設定範本 |
| [scripts/](../scripts/) | 翻譯核對 |
| [tests/](../tests/) | 既有自動檢查 |
| [docs/](README.md) | 部署、發布與維護文件 |

## 本機開發

取得原始碼後保留資料夾結構。前端沒有額外的編譯步驟，直接開啟 `index.html` 即可編輯與預覽。需要本機查譜時，在專案根目錄執行：

```sh
node server.js
```

瀏覽 `http://127.0.0.1:18764/`；Windows 也可使用[啟動編輯器.cmd](../啟動編輯器.cmd)，它會開啟 HTML 並啟動服務。修改程式後重新載入頁面。

本機服務只監聽 `127.0.0.1:18764`，沒有公開版的帳號驗證及流量控制，不能直接對外開放。直接開啟 HTML 和本機網址的儲存來源不同，開發時請固定一種方式，避免誤以為草稿遺失。

本機版由 `js/local-access.js` 呼叫本機服務；公開版由 `js/access.js` 呼叫同源後端。公開入口不提供本機免登入模組，也不切換匿名鏡像或重試其他資料來源。

## 公開站部署

依[公開版部署](PUBLIC_DEPLOYMENT.md)準備自己的 OAuth 應用程式、SQLite 與 HTTPS 代理。環境檔、備份和資料庫放在工作副本之外。請標示實際營運者，並更新隱私聯絡方式及原始碼位置。

### 資料流與草稿

- 本機版後端讀取 osu! 公開頁面；公開版驗證登入後使用官方 API，並共用快取與配額。玩家不需自行申請 API Key。
- 草稿、個人範本與常用玩家先保存在瀏覽器；登入並啟用[帳號雲端同步](CLOUD_SYNC.md)後會合併至帳號供跨裝置存取。遠端媒體仍會連線到各自來源，詳見[第三方來源](../THIRD_PARTY_NOTICES.md)。
- SQLite 保存公開站所需的工作階段、權杖、配額、快取與更新紀錄等資料。反向代理、應用及託管平台都應避免記錄授權碼、權杖、Cookie 與草稿。

## 版本與更新

程式在同一個公開倉庫維護。推送到主線後，管理員從頭像選單的「系統設定」安裝所選版本。部署方式見[部署單一網站程序](RELEASE_CONTENTS.md)，日常操作見[管理員更新](ADMIN_UPDATES.md)，文字維護見[更新紀錄](CHANGELOG.md)。

## 文件與截圖維護

根目錄 [README.md](../README.md) 與 [README.en.md](../README.en.md) 面向使用者，保持功能、登入需求、備份說明及圖片一致。開發、環境變數與管理操作放在本文件或對應專門文件。

文件截圖位於 [docs/images](images/)，拍攝方式及示範資料說明見[截圖維護](images/README.md)。請從實際介面拍攝，使用另建草稿，勿放入管理員介面、既有私人作品、Cookie 或憑證。


## 相關文件

[文件索引](README.md) · [協助翻譯](TRANSLATING.md) · [分享預覽](SHARING.md) · [登入與防濫用設計](AUTH_PLAN.md) · [授權](../LICENSE) · [第三方來源與授權](../THIRD_PARTY_NOTICES.md)
