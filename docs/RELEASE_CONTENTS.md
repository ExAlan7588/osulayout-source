# 部署單一網站程序

使用 Linux、Node.js、Git、Bubblewrap、PM2 與 HTTPS 反向代理。先完成[公開版設定](PUBLIC_DEPLOYMENT.md)。下列路徑對應 [deploy/start](../deploy/start)。其他部署位置請同步調整掛載來源和 PM2 入口。

| 路徑 | 用途 |
| --- | --- |
| `/etc/osulayout/osulayout.env` | PM2 執行帳號可讀的網站設定，限制其他帳號存取 |
| `/opt/osulayout/` | 安裝 `deploy/start`、`deploy/boot.cjs` 與 `deploy/ecosystem.config.js`。固定檔案由主機管理，網站無寫入權限 |
| `/opt/osulayout/releases/` | 程式版本、本機 Git 快取和 `deployment.json`，僅網站執行帳號讀寫 |
| `/var/lib/osulayout/data/` | SQLite 及其寫入日誌，目錄限執行帳號存取 |
| `/var/lib/osulayout/media/` | 唯讀選用音效，沒有音效時建立空目錄 |
| `/var/lib/osulayout/public/assets/` | 公開的版本化 JS、CSS、標誌與訪客頭像。Caddy 需要讀取權限 |

## 首次部署

1. 準備上表的目錄和設定。將 [assets.Caddyfile](../deploy/assets.Caddyfile) 中的資產路由放在一般代理之前，保留 HTTPS、正式 Host 和既有來源限制。只有資產目錄可由檔案伺服器讀取。
2. 在核准的公開倉庫工作副本內，以 PM2 執行帳號執行 `node --env-file=/etc/osulayout/osulayout.env deploy/initialize.js <完整提交碼>`。它比對遠端主線、準備程式與資產，並拒絕覆蓋已存在的部署狀態。自架站應先將 `SOURCE_REPOSITORY` 指向自己維護的來源。
3. 使用 `pm2 start /opt/osulayout/ecosystem.config.js --only osulayout` 啟動單一 fork 程序。若同一 PM2 還管理其他服務，先核對現有程序清單與開機設定，保留其他應用原有的狀態。
4. 確認 `/healthz` 的版本、`/source` 對應的公開提交和首頁資產。平時從[系統設定](ADMIN_UPDATES.md)更新即可。

## 維護邊界

網站透過 Bubblewrap 取得獨立的檔案和程序視圖，使用主機網路。啟動時只掛載執行所需的檔案，不掛載家目錄、PM2 控制介面或 Docker。其他能以同一主機帳號直接執行的程式仍具有該帳號的檔案權限。

每次更新只取網站入口、後端、前端、版本資訊和圖示。部署工具、環境檔、資料庫及主機媒體由營運者管理。無額外 npm 執行依賴。若改動固定入口、主機需求或 SQLite 格式，須在主機上協調部署並保留可用備份。保留目前與前版目錄，舊分頁仍可能需要更早的版本化資產。
