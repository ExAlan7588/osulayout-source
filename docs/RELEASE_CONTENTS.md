# 發布內容與不中斷更新

## 三種內容各自保存

| 內容 | 保留 | 排除 |
| --- | --- | --- |
| 公開原始碼 | 前後端、兩種 README、公開文件、授權、鎖定檔、部署及封裝工具、既有檢查 | 彩蛋音檔、實際環境檔、私人交接與備份紀錄、Git 私人歷史、日誌、草稿 |
| 正式執行包 | 公開服務、前端、版本資訊、授權聲明、另行管理的彩蛋音檔 | 本機免登入服務、測試、README、部署文件、私人資料、實際憑證、node_modules |
| 私人維護倉庫 | 完整開發歷史及私人維護文件 | 實際憑證、node_modules、產生的 dist、日誌與使用者草稿 |

檔案清單由 scripts/release-files.js 統一定義。公開倉庫為 [osulayout-source](https://github.com/ExAlan7588/osulayout-source)，使用新的乾淨歷史，避免公開舊版中的音檔。公開快照保留播放程式及素材路徑；音檔不包含在程式授權內，自行部署時另備有權使用的素材。缺少素材會明示播放錯誤。

正式環境設定與 Redis 資料放在版本目錄之外。更換版本時沿用相同的 Redis、namespace、正式網址及 Cookie 設定，以保留登入與配額。草稿繼續存於同一個網站來源的瀏覽器儲存空間；此版不修改草稿格式或儲存鍵。

## 產生版本

先提交變更，再從該完整 Git commit 匯出。輸出目錄必須尚未存在，不覆寫舊發布包。

~~~sh
node scripts/export-release.js source /absolute/path/source-snapshot COMMIT
node scripts/export-release.js runtime /absolute/path/runtime-release COMMIT
~~~

每個輸出包含 release.json 與 release-manifest.json；後者記錄來源版本、用途及檔案 SHA256。執行包會把首頁所引用的 JS、CSS 與標誌改為 /assets/完整commit/檔名，同時產生 public-assets/assets/完整commit/。

公開快照是獨立倉庫。維護者必須從匯出目錄建立或更新乾淨的公開歷史，不能直接把私人倉庫的分支或標籤推到公開遠端。公開快照內的 release.json 記錄對應的維護版本；公開 commit 產生後，將其完整 /tree/commit 網址寫入部署環境的 SOURCE_URL，不要只指向會移動的 main。

正式站若有尚未納入維護倉庫的程式或啟動設定，先整理為無機密範本並納入公開快照。既有 /downloads/osulayout-source.zip 應換為同版本、排除音檔的新包，或明確轉向該公開 Git 版本；僅更改導覽列連結不會移除舊下載內容。

## 更新前準備

1. 核對目標 commit、公開對應版本與 manifest。以新目錄準備執行包，安裝鎖定的正式依賴，不在目前服務目錄原地 git pull 或 npm install。
2. 確認原有 PM2 程序名稱、執行帳號、環境檔位置及開機還原配置。範本使用 /usr/local/bin/node 與 /etc/osulayout/osulayout.env；若實際部署不同，先調整範本並一併發布。不要啟動第二個 PM2 daemon 或影響其他機器人。
3. 將 public-assets/assets/目標commit 整個目錄發布至 /var/lib/osulayout/public/assets/目標commit，保持檔名與內容不變。複製完成後才切換 worker；舊版本資產繼續保留。
4. 將 deploy/assets.Caddyfile 合併進現有網站區塊，保留 Cloudflare 可信來源、TLS、玩家 IP 與原有網站設定。使用互斥 handle 路由：版本資產交由 Caddy，其餘請求反代 Node。先驗證完整 Caddy 設定，再 reload。
5. 核對 SOURCE_URL 的公開 commit 及實際環境檔。OAuth、Redis 密碼等留在受保護檔案，不寫入 ecosystem、公開倉庫或交接輸出。

在新的執行包內安裝依賴：

~~~sh
npm ci --omit=dev
~~~

## 滾動切換與回復

deploy/ecosystem.config.js 定義同一應用的兩個 cluster worker。每個 worker 連接 Redis 並完成監聽後送出 ready。接到 SIGINT 或 SIGTERM 時，先關閉 HTTP 入口，再等待既有請求及稽核，最後關閉 Redis 連線。

**既有服務第一次從 fork 改為 cluster，不屬於已驗證的不中斷更新。** 先由部署者核對實際 PM2 版本與現行啟動設定，完成初次遷移；之後維持同一個應用名稱及 cluster 模式。

在同一個服務帳號及 PM2 環境中，將 OSULAYOUT_RELEASE_DIR 設為準備完成的版本絕對路徑，再針對該應用 reload：

~~~sh
export OSULAYOUT_RELEASE_DIR=/absolute/path/runtime-release
pm2 reload /absolute/path/source-snapshot/deploy/ecosystem.config.js --only osulayout --update-env
~~~

範本的 ready 等待為 30 秒，關閉等待為 60 秒，沒有開啟檔案監看。這些值明列於設定檔；它們是程序管理器的切換期限，不是容量或絕對無中斷保證。PM2 超時可能退回 restart，發生時需明確回報失敗，不能將它記為不中斷切換成功。

切換後檢查 PM2 的兩個 worker 都是新版本，GET /healthz 回傳目標 revision 且 Redis 正常；一次健康回應不足以證明兩個 worker 都完成更新。確認新首頁引用新資產且舊資產仍可讀取，另核對登入、來源限流及正在編輯的草稿。確認完成後才使用 pm2 save 更新開機配置。

若需回復，保留目前 Redis 與環境檔，將 SOURCE_URL 還原為舊版公開 commit，再將 OSULAYOUT_RELEASE_DIR 指回上一個完整版本並 reload 同一應用。不刪除兩版資產。確認舊版健康狀態後再保存 PM2 配置。回復程式不能回復已清除的瀏覽器資料，因此發布程序不會清除草稿。

## 使用者已開啟的頁面

更新不會強制重新整理頁面，也不替換目前記憶體中的編輯器。舊分頁繼續使用已載入的版本，重新載入才取得新版本。保留舊版靜態資產可避免切換期間 HTML 與 JS/CSS 混用；後續 API 改動也必須維持舊分頁所需的相容性。

草稿保留的前提是繼續使用相同協定、網域、連接埠與瀏覽器設定檔，並且沒有清除網站資料。多圖封面工具中的未匯出圖片仍是頁面暫存，更新流程不會自動刷新，但使用者自行重新整理前仍需先下載成品。

## 驗證範圍

本機語法與既有檢查只能驗證程式層面。PM2 滾動切換、Caddy 路由、代理 IP、Redis 故障及更新中的使用者連線需要在部署環境驗證。尚未完成的項目應保留在[發布清單](RELEASE_CHECKLIST.md)，不可用範本或候選包產生成功代替正式切換結果。
