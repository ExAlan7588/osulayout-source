# 開發與部署指南

本文件給修改程式、架設公開站與維護版本的人。一般使用者請直接看[使用說明](../README.md)或開啟 [osu! Layout](https://osulayout.com/)。

[專案結構](#專案結構) · [本機開發](#本機開發) · [公開站部署](#公開站部署) · [版本與更新](#版本與更新) · [相關文件](#相關文件)

## 選擇執行方式

| 目的 | 入口 | 需要什麼 |
| --- | --- | --- |
| 使用線上工具 | [osulayout.com](https://osulayout.com/) | 瀏覽器；線上查詢需 osu! 登入 |
| 修改前端、離線編輯 | `index.html` | 瀏覽器 |
| 在本機查譜或匯入公開說明 | `server.js` | Node.js，無 npm 依賴、免登入 |
| 自行架設公開站 | `public-server.js` | Node.js、npm 依賴、Redis、HTTPS 反向代理、自己的 osu! OAuth 應用程式 |

專案在 [package.json](../package.json) 宣告 Node.js `>=22.17.1`；依賴版本以 [package-lock.json](../package-lock.json) 為準。

## 專案結構

| 路徑 | 職責 |
| --- | --- |
| [index.html](../index.html) | 共用前端頁面與對話框 |
| [js/](../js/) | 編輯器、區塊、BBCode、草稿、翻譯及帳號介面 |
| [css/](../css/) | 編輯器、範本、預覽與對話框樣式 |
| [server.js](../server.js) | 僅供本機使用的公開譜面與官方圖片讀取 |
| [public-server.js](../public-server.js)／[backend/](../backend/) | 公開站入口、OAuth、工作階段、Redis 配額、快取與管理功能 |
| [updater/](../updater/) | 獨立更新程序、版本驗證、安裝及回復 |
| [deploy/](../deploy/) | PM2、Caddy 與獨立更新服務的設定範本 |
| [scripts/](../scripts/) | 原始碼匯出、更新包封裝與翻譯核對 |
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

### 既有檢查

在專案根目錄執行既有檢查，整套程序必須有 **60 秒硬逾時**。以下範例適用於提供 `timeout` 指令的環境：

```sh
timeout 60s node --test
```

Windows 執行時，請由工作執行器或 CI 為 Node 程序設定相同的 60 秒期限；Windows 的 `timeout.exe` 是倒數等待工具，不能代替程序逾時。發布前另核對 JavaScript 語法、差異空白、語言切換與實際頁面。完整範圍見[發布清單](RELEASE_CHECKLIST.md)。

## 公開站部署

公開站必須透過 `public-server.js` 提供 HTML 與同源 API。只上傳靜態檔案不會啟用 OAuth 或受保護查詢。

1. 安裝專案要求的 Node.js，在專案目錄執行 `npm ci`。
2. 準備受存取控制保護的 Redis。使用同一 osu! 應用程式的程序，需共用 Redis 與 `REDIS_NAMESPACE`。
3. 依 [.env.example](../.env.example) 建立受保護的環境檔，填寫必要設定。實際 `.env` 不提交 Git，也不放進發布包。
4. 在自己的 osu! 帳號建立 OAuth 應用程式，填入 `OSU_CLIENT_ID`、`OSU_CLIENT_SECRET`，並讓回呼完全符合 `PUBLIC_ORIGIN/auth/osu/callback`；`PUBLIC_ORIGIN` 使用正式 HTTPS 網址。
5. 設定同源 HTTPS 反向代理、正式 Host 及可信代理來源。公開連接埠僅供代理存取，再以 `npm run start:public` 啟動。
6. 設定與執行版本相符的公開 `SOURCE_URL`、實際 `PRIVACY_CONTACT`，依[發布清單](RELEASE_CHECKLIST.md)驗證登入、查詢、登出與故障行為。

**完整必要設定、配額、代理 IP、工作階段及資料保存期限，以[公開版部署](PUBLIC_DEPLOYMENT.md)與環境範例為準。** 這裡是操作入口，不取代完整部署步驟。缺少或無效設定會明確停止啟動。

自行部署需使用自己的 OAuth 應用程式、Redis 與營運聯絡方式，並標示實際營運者。若啟用管理功能，`ADMIN_OSU_USER_ID` 填入自己的數字玩家 ID。網站名稱或相同介面不表示原作者認可，詳見[安全與專案來源](SECURITY.md)。

### 資料流與草稿

- 本機版後端讀取 osu! 公開頁面；公開版驗證登入後使用官方 API，並共用快取與配額。玩家不需自行申請 API Key。
- 草稿、個人範本與常用玩家先保存在瀏覽器；登入並啟用[帳號雲端同步](CLOUD_SYNC.md)後會合併至帳號供跨裝置存取。遠端媒體仍會連線到各自來源，詳見[第三方來源](../THIRD_PARTY_NOTICES.md)。
- Redis 保存公開站所需的工作階段、權杖、配額、快取與更新紀錄等資料。反向代理、應用及託管平台都應避免記錄授權碼、權杖、Cookie 與草稿。

## 版本與更新

先提交完整變更，再從固定 Git commit 匯出。公開原始碼與正式執行包用途不同，不能以 GitHub 自動產生的 Source code ZIP 代替 runtime。

| 工作 | 文件 |
| --- | --- |
| 匯出 source／runtime、版本化資產、PM2 滾動切換及回復 | [發布內容與更新](RELEASE_CONTENTS.md) |
| 設定獨立更新服務、GitHub Release 附件及管理員系統設定 | [管理員更新](ADMIN_UPDATES.md) |
| 線上撰寫或以檔案維護公開更新紀錄 | [更新紀錄維護](CHANGELOG.md) |
| 每次發布的程式、權限、資料與實機核對 | [發布清單](RELEASE_CHECKLIST.md) |

更新服務只接受伺服器 `UPDATER_REPOSITORY` 指定的正式 Release，並核對來源 commit、附件雜湊及 manifest。匯出、打包與更新服務的 `UPDATER_SOURCE_REPOSITORY` 必須一致；瀏覽器不能指定更新來源。

管理員可從頭像選單管理更新紀錄，或在系統設定中比對網站與更新包內容。**儲存合併紀錄會立即公開文字；安裝程式版本是另一個操作。** 更新器本身需獨立部署及重啟，詳細步驟與驗證範圍見對應文件。

本機檢查通過不代表 PM2、Caddy、Redis、Release 下載及真實連線的更新流程已驗證。保留前一版程式與資產，正式切換時沿用原有資料與網站來源；不要清除 Redis 或瀏覽器資料。

## 文件與截圖維護

根目錄 [README.md](../README.md) 與 [README.en.md](../README.en.md) 面向使用者，保持功能、登入需求、備份說明及圖片一致。開發、環境變數與管理操作放在本文件或對應專門文件。

文件截圖位於 [docs/images](images/)，拍攝方式及示範資料說明見[截圖維護](images/README.md)。請從實際介面拍攝，使用另建草稿，勿放入管理員介面、既有私人作品、Cookie 或憑證。

公開原始碼採明確檔案清單，[scripts/release-files.js](../scripts/release-files.js) 中的 `SOURCE_FILES` 必須包含新增文件與圖片。不要把整個私人文件目錄直接納入公開快照；runtime 不需要 README 截圖。

## 相關文件

[文件索引](README.md) · [協助翻譯](TRANSLATING.md) · [分享預覽](SHARING.md) · [登入與防濫用設計](AUTH_PLAN.md) · [授權](../LICENSE) · [第三方來源與授權](../THIRD_PARTY_NOTICES.md)
