# 管理員系統設定與 GitHub 更新

本機程式提供管理員入口及獨立更新服務。正式站必須完成首次部署與實機驗證，才能使用；本機檢查通過不代表已上線。

同一位管理員可從頭像選單「撰寫更新紀錄」編輯對訪客公開的公告，操作見[更新紀錄維護](CHANGELOG.md)。這個入口只發布文字，不會安裝程式版本。

帳號封鎖、網站公告、維護開關、操作紀錄、快取、雲端同步狀態、官方範本與用量統計另位於頭像選單「管理中心」，見[管理中心文件](ADMIN_CONSOLE.md)。

## 操作與權限

以 ADMIN_OSU_USER_ID 指定的 osu! 帳號登入，點頭像 → 系統設定 → 檢查更新，查看更新內容後按「立即更新」並確認。後端根據已驗證的數字玩家 ID 授權，所有管理員 API 都重新檢查工作階段；POST 另驗證同源 Origin 及 CSRF token。本機免登入版不提供管理員入口。

版本來源為 UPDATER_REPOSITORY 指定的最新正式 GitHub Release。commit、草稿及 prerelease 不觸發部署。更新工作由獨立程序執行，關閉對話框或替換網站 worker 不會取消。介面每四秒讀取進度；通訊失敗會明確顯示並停止自動讀取，可按「重新讀取狀態」。請求逾時不代表後端工作已取消。

## 受信任的來源設定

更新器只讀取受保護伺服器環境檔中的 UPDATER_REPOSITORY（發布倉庫）與 UPDATER_SOURCE_REPOSITORY（對應的公開原始碼倉庫），兩者都必須明確填入 OWNER/REPOSITORY。合法自行部署者可設定自己的兩個受信任倉庫；程式沒有固定原作者倉庫，也不會在設定缺失時自動補入來源。原作者站與原作者倉庫的辨識連結不參與更新來源選擇。

對於熱更新，瀏覽器只能提出固定的 status、check、review、install、rollback 操作及伺服器產生的版本 selection。這些操作與本機更新 socket 不接受請求本文，並拒絕查詢參數。另有管理員更新紀錄合併 API，只接受 revision 與 entries 文字資料；selection 由標頭傳入。沒有可提交 repository、owner、下載 URL、source URL 或 shell 指令的欄位。Release 的 sourceUrl 必須是 UPDATER_SOURCE_REPOSITORY 下的完整 commit 網址，且該公開 commit 可讀取；執行包 manifest 的 publicRepository 也必須等於設定的原始碼倉庫。

修改受信任來源需由部署者修改受保護設定並重啟更新器，再重新檢查版本。來源、權限、固定 commit、附件或雜湊不符會明確失敗；不切換至其他倉庫、鏡像站或下載網址，也不執行 Release 提供的命令。若更改原始碼倉庫，舊執行包的來源標記亦須符合目前設定，否則回復驗證會明確失敗。

## 發布附件

| 檔案 | 內容 |
| --- | --- |
| osulayout-update.json | schema、Release 標籤、完整 revision、公開 source commit、執行包 SHA256 與大小，以及更新紀錄快照與其檔案 SHA256 |
| osulayout-runtime.tar.gz | runtime、release.json、release-manifest.json 及版本化 public-assets |

從完整 commit 匯出後產生附件。匯出及封裝時都必須明確設定 UPDATER_SOURCE_REPOSITORY，並與更新服務設定相同；兩個工具共用倉庫格式驗證，缺少或格式錯誤會直接停止。輸出目錄必須尚未存在，RELEASE_TAG 要與 Release 完全一致，公開來源網址要指向設定倉庫中的完整公開 commit。

~~~sh
export UPDATER_SOURCE_REPOSITORY=ExAlan7588/osulayout-source
node scripts/export-release.js runtime /absolute/path/runtime COMMIT
node scripts/build-update.js /absolute/path/runtime /absolute/path/OUTPUT RELEASE_TAG PUBLIC_SOURCE_COMMIT_URL
~~~

PowerShell 使用 `$env:UPDATER_SOURCE_REPOSITORY = 'ExAlan7588/osulayout-source'` 設定相同環境變數。自行部署時改成自己的公開原始碼倉庫。匯出工具將設定寫入 release-manifest.json 的 publicRepository；封裝工具與更新服務都會核對，來源不符時不產生可安裝的新包或繼續切換。

工具只產生檔案，不建立 Release、不提交也不推送。GitHub 自動產生的 Source code ZIP 不能充當 runtime。不要使用缺少本次完整變更的舊 dist 候選包。

檢查版本時綁定 Release ID、附件 ID、GitHub SHA256 digest、大小與 descriptor；確認更新時重新比對，再下載固定附件 ID。Release 或附件改變會要求重新檢查，不改裝其他版本。解壓拒絕絕對路徑、目錄穿越、連結及重複條目，並核對所有 manifest 檔案，包含 public-assets。校驗失敗不進行切換。

若 Release 倉庫需要授權，fine-grained token 只需該倉庫 Contents: read，保存在更新服務環境檔。token 不傳到瀏覽器、網站 worker、npm 或 PM2 子程序。SHA256 驗證完整性；發布帳號與倉庫權限仍決定可以發布哪些程式碼。

## 首次部署

1. 核對服務帳號、PM2_HOME、應用名稱、Node/npm/PM2 路徑及網站環境檔，沿用原有 PM2 daemon。網站必須已是指定數量的 cluster worker；首次 fork 轉 cluster 另行維護。
2. 手動部署包含本功能的完整 runtime，放在 UPDATER_RELEASES_DIR 內。將 .env.example 的 ADMIN_OSU_USER_ID、UPDATE_SOCKET_PATH、WORKER_EVENTS_DIR 合併進現有環境檔，沿用 OAuth、Redis、namespace 及網站來源。
3. 將 updater/、backend/http.js、backend/errors.js、js/changelog-model.js、package.json 與鎖定檔放入固定工具目錄，例如 /opt/osulayout-updater，執行 npm ci --omit=dev --ignore-scripts。工具目錄獨立於網站版本，更新器自身需另行部署及重啟。既有更新器加入紀錄比對功能時，也需更新這些工具檔；保留伺服器現有的環境設定與必要的 PM2 相容修改。
4. 依 deploy/updater.env.example 建立受保護的 /etc/osulayout/updater.env，替換所有倉庫、INITIAL_RELEASE 與公開 commit 佔位內容。網站 WORKER_EVENTS_DIR 與更新器 UPDATER_WORKER_EVENTS_DIR 必須相同，socket 亦同。
5. 依 deploy/osulayout-updater.service 調整帳號、群組、PM2_HOME 及路徑，再安裝 systemd 服務。更新器使用原服務帳號，需能操作原 PM2、讀取網站設定、寫入版本、狀態與資產目錄；不需 root。socket 與狀態僅允許該帳號讀寫。
6. 建立狀態與 worker events 目錄，先重載網站，確認每個 worker 有 ready 紀錄，再啟動更新器。Caddy 須已使用 deploy/assets.Caddyfile 的版本資產路由，並可讀取資產目錄。更新期間不修改 Caddy 設定。
7. 完成下方實機驗證後，才將功能列為可用。

systemd 使用 RuntimeDirectory 管理 socket。手動啟動若因異常退出留下 socket，下次 listen 會明確失敗；先確認沒有更新器仍在執行，再處理遺留 socket，不刪除 state.json 來重置。

首次啟動記錄現有部署，之後讀取持久化 state.json。執行中被停止的工作標記 interrupted，不自動重送或回復。狀態檔損壞會停止啟動，不會重建成假初始狀態。

## 切換、回復與資料

### 在熱更新介面合併更新紀錄

1. 檢查更新後，按「比對／重新載入紀錄」。伺服器重新核對所選 Release、附件與 selection，再讀取最新網站紀錄。
2. 選擇一筆，並列查看網站與包內內容。預設保留網站既有內容，加入包內獨有紀錄；可逐筆按「保留網站這筆」、「採用包內這筆」，或編輯合併結果。更新紀錄及此編輯區保留繁體中文，不納入翻譯 JSON。
3. 按「儲存合併紀錄（立即公開）」後寫入 Redis，所有訪客即可閱讀。此步驟與安裝分開；安裝失敗或回復程式不撤銷已公開的文字。尚未儲存的草稿不會隨安裝發布，可先下載 JSON 備份。
4. 按「立即更新」並確認，才執行程式切換。關閉後重新開啟同一頁面的設定保留草稿；重新整理或登出不保留草稿。

合併以 ID 優先配對，再比對版本；相同版本但 ID 不同時保留網站 ID，避免複製成兩筆。ID 與版本分別指向不同紀錄時明確報錯，需先透過「撰寫更新紀錄」處理識別衝突。合併保留雙方每筆紀錄，不提供刪除功能。儲存會重新驗證 Release selection，並使用 Redis 原子修訂比對；若其他分頁先發布，回傳 409 並保留草稿，需下載備份、重新比對後處理。

新版打包工具把指定 runtime 的 js/changelog-data.js 內容及 SHA256 寫入 descriptor；安裝時核對 runtime manifest 的對應雜湊。紀錄快照隨 descriptor 一起受 GitHub 附件 digest 及 selection 綁定。舊 schema 1 附件仍可安裝，但缺少快照時明確顯示無法比對，不宣稱已合併；需要使用新版工具重新打包。網站與獨立更新服務都需更新後，才有完整比對操作。

### 程式部署

更新依序下載、驗證、安裝鎖定依賴、發布版本化資產、PM2 reload、逐一驗證所有 worker，最後保存啟動配置。依賴安裝使用 ignore-scripts；未來依賴若需要安裝腳本，需明確調整發布契約，不在執行時自動放寬。

除了實際 /healthz 的 revision、PID 與 Redis 健康狀態，也驗證同一 worker slot 的生命週期：新版 ready 必須先於舊版開始關閉，舊版必須完成優雅關閉。紀錄缺失、PM2 timeout/restart、worker 不符或健康驗證未涵蓋所有程序都不能標為完成。這仍不能取代真實連線的不中斷驗證。

失敗會保留階段、原因與歷史，不自動回復。切換開始後保留 recovery target，可由管理員確認「切回上一版」。回復重新核對 revision 及 manifest。若 PM2 已無完整線上 cluster，網頁回復也會明確失敗，須先依 PM2 實際狀態處理服務。

SOURCE_URL 隨目標版本透過 PM2 傳入並保存，對應 descriptor 的固定公開 commit，不覆寫原環境檔。保留舊版目錄與資產，不清 Redis 或瀏覽器資料，不強制刷新已開啟的編輯器。更新器沒有自動清理舊版功能。

## 正式環境待驗證

- 訪客、一般帳號及管理員的入口與 API 權限；Origin／CSRF 無效時拒絕操作。
- 無正式 Release、token 無效、附件缺失或校驗錯誤時明確失敗，不切換。
- 正常更新、關閉再開對話框、網站重載期間進度及歷史持續保存。
- 每個 worker 的版本、ready、優雅關閉與 Redis 正確；新舊靜態資產可讀，持續觀察真實連線及草稿。
- 手動回復完整上一版，來源連結隨版本切換，其他服務正常。
- 中斷更新器後標示 interrupted，不宣稱完成或自動重新執行。
