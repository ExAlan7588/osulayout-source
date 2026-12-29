# 公開版登入與防濫用

公開入口為 `public-server.js`；`server.js` 仍是免登入的本機工具，不能對外發布。前端共用編輯器，但公開入口只載入 `js/access.js`，不提供 `js/local-access.js`，也不轉送至本機服務或匿名鏡像。

## 部署需求

公開版提供 OAuth、後端工作階段、帳號雲端同步、玩家與來源限流、共用配額與快取，以及操作紀錄。部署需要 Node.js、Redis、HTTPS 反向代理及 osu! OAuth 應用程式。雲端同步沿用既有 Redis，不需新增環境變數；持久化、備份與衝突行為見[帳號雲端同步](CLOUD_SYNC.md)。

環境範例採用本站公開網址；自行部署時，請換成自己的正式網域，並在 osu! 登記相符的 /auth/osu/callback 回呼網址。

初始門檻、期限與大小列於環境變數範例及下表。實際 OAuth、Redis 密碼與代理信任來源由部署者設定。版本封裝與更新方式見[發布內容與更新](RELEASE_CONTENTS.md)。

## 自行部署的 OAuth 與營運者身分

自行部署公開網站時，請在自己的 osu! 帳號設定建立 OAuth 應用程式，使用能辨識該站營運者的應用程式名稱。取得的 Client ID 與 Client Secret 屬於你的應用程式，不使用原作者網站的憑證、Redis 或玩家工作階段。應用程式要求的 identify public 權限維持原樣，不需玩家各自申請 API Key。

將 PUBLIC_ORIGIN 設為你的 HTTPS 網址，並在 osu! 應用程式登記完全相符的 PUBLIC_ORIGIN/auth/osu/callback。把 OSU_CLIENT_ID、OSU_CLIENT_SECRET 與自己的 REDIS_URL 填入伺服器受保護的環境檔；Client Secret 不放進前端、Git 或公開下載內容。僅更換網域或上傳靜態檔案不會啟用登入後端。

玩家授權的是該部署使用的 OAuth 應用程式。請將你的網站、OAuth 名稱、隱私聯絡方式及來源連結設為實際營運資訊，並明確標示為獨立部署或修改版。保留原有著作權、授權及必要的素材署名，不將原作者維護站的連結當作你的網站已獲認可的證明。詳見[安全與專案來源](SECURITY.md)。

若啟用管理員更新功能，將 ADMIN_OSU_USER_ID 設為你自己的數字玩家 ID，並在更新器受保護設定中指定自己信任的發布與原始碼倉庫。不要直接沿用範例中的管理員或營運聯絡資料；設定方式見[管理員更新](ADMIN_UPDATES.md)。

## 啟動

1. 安裝 Node.js 22.17.1 或更新的受支援版本，在專案目錄執行 `npm ci`。
2. 提供受存取控制保護的 Redis。所有使用同一 osu! 應用程式的程序必須共用相同 Redis 與 `REDIS_NAMESPACE`。保留必要持久化資料，避免重啟清空仍在有效時間內的配額；Redis 不可公開匿名存取。
3. 將 `.env.example` 複製為 `.env`，明確填入所有必要值。缺少或無效設定會停止啟動，不提供隱藏預設值。`.env` 不納入版本或發布內容。
4. 在 osu! 應用程式登記固定回呼 `PUBLIC_ORIGIN/auth/osu/callback`，填入 Client ID 與 Client Secret。僅要求 `identify public`。`PUBLIC_ORIGIN` 必須使用 HTTPS，不含路徑。
5. 執行 `npm run start:public`。由 HTTPS 反向代理轉送至 `HOST:PORT` 並保留正式 Host。若設定 `TRUSTED_PROXY_IPS`，代理必須覆寫 `X-Real-IP` 為單一實際玩家 IP；只有明確信任的連線來源可使用該標頭。服務連接埠只供代理存取。
6. 設定 SOURCE_URL 指向與此次部署相符的公開 Git commit，例如公開倉庫的 /tree/完整commit，並填入公開顯示的 PRIVACY_CONTACT。隱私與額度頁位於 /privacy，原始碼連結 /source 會轉向指定的 Git 版本。

靜態網站不能單獨執行授權後端。請由公開入口提供 HTML 與同源 API，不要把供本機開啟的 `index.html` 直接當成公開入口。

## PM2 滾動更新

部署輸出由 scripts/export-release.js 建立，將 HTML 引用的 JavaScript、CSS 與標誌改為含完整版本號的路徑。先將該版本靜態檔發布至 Caddy 的共用靜態目錄，再以 deploy/ecosystem.config.js 的雙程序 cluster 與 ready 訊號逐一 reload。舊程序停止接收新連線，等待請求與稽核完成後關閉 Redis 連線。完整操作及回復程序見[發布內容與更新](RELEASE_CONTENTS.md)。

GET /healthz 會實際向 Redis PING，成功回傳 status 與 revision，不含憑證或玩家資料。檢查本機連接埠時仍須提供正式 Host；若連線來源列為可信代理，也須依代理設定提供實際有效來源 IP。

## 誰的 API 額度

玩家不必申請 API Key。站方建立 OAuth 應用程式，玩家各自授權；查詢以發起玩家的 Access Token 呼叫官方 API，不借用其他玩家的權杖。

| 操作 | 官方 API / OAuth 成本 |
| --- | --- |
| 編輯、預覽、複製、文字範本、本機草稿 | 無 |
| 登入 | 授權碼交換，接著一次 `/me` 身分查詢 |
| 更新過期權杖 | 一次 OAuth 更新；同一工作階段合併同時更新 |
| 讀譜、難度、公開說明 | 共用譜面資料快取；未命中才讀一次官方譜面 API |
| 官方封面 | 先確認譜面公開資料，再讀圖片站；若譜面快取未命中，仍需一次譜面 API；圖片下載本身不附 OAuth 權杖 |
| 登出 | 撤銷本站工作階段並刪除本站權杖，不呼叫官方 API |

300 人編輯不等於 300 次查詢；300 人查同一譜面可合併，但各自先通過授權。300 人查不同譜面仍會消耗多次查詢。本站使用全站共用的保守配額，不能把每位玩家的權杖當作獨立擴充額度。

## 設定與限制

| 設定 | 用途 |
| --- | --- |
| `USER_REQUESTS_PER_MINUTE` | 初始值 30；依已驗證的數字玩家 ID 計算受保護讀取，包含快取命中；重新登入不重置 |
| `SOURCE_REQUESTS_PER_MINUTE` | 初始值 120；同一來源的 `/api/` 和 `/auth/` 請求，包含登入狀態查詢 |
| `LOGIN_REQUESTS_PER_MINUTE` | 初始值 5；同一來源開始登入的次數，並非登入成功次數 |
| `GLOBAL_API_REQUESTS_PER_MINUTE` | 實際發出的官方 API 請求，包含 `/me`；連續 60 秒上限最多 60 |
| `TOKEN_REQUESTS_PER_MINUTE` | 初始值 60；全站 OAuth 授權碼交換及更新權杖的共用額度 |
| `SESSION_IDLE_SECONDS` / `SESSION_ABSOLUTE_SECONDS` | 初始值 86400 / 604800，即後端無活動 24 小時及登入最長 7 天；閒置期限不可大於絕對期限 |
| `OAUTH_STATE_TTL_SECONDS` | 初始值 600，即綁定瀏覽器的單次登入流程有效 10 分鐘 |
| `CACHE_TTL_SECONDS` / `COVER_CACHE_TTL_SECONDS` | 初始值 600 / 3600，即公開譜面快取 10 分鐘、指定圖片快取 1 小時 |
| `UPSTREAM_TIMEOUT_MS` | 初始值 10000，即上游請求期限 10 秒；查詢鎖與更新權杖鎖使用其 4 倍租期；超時明示失敗，不自動重送 |
| `MAX_UPSTREAM_JSON_BYTES` / `MAX_COVER_BYTES` | 初始值各 4194304，即單份上游 JSON 與圖片各最多 4 MiB，超過即中止並回錯誤 |
| `AUDIT_RETENTION_DAYS` | 初始值 7；紀錄依 UTC 日分組，該日最後一次寫入後再保留 7 天，由 Redis 自動過期 |

每位玩家、來源與登入門檻已確認為任一連續 60 秒內分別最多 30、120、5 次，全站 API 及 OAuth 交換與更新額度分別最多 60 次。其他已確認的初始值見上表及 `.env.example`，均可透過環境變數調整。範例不會自動載入，OAuth、Redis 與代理信任設定仍須由部署者完成；缺少必要設定仍會停止啟動。修改設定後重新啟動。要停止防濫用服務即停止公開入口，不提供匿名繞過開關。

工作階段的閒置時間只依送達後端的工作階段請求更新；持續在瀏覽器編輯文字不會延長期限。紀錄使用每日分組，最早一筆可能保存接近 8 天，並非每一筆事件都精確於第 7 天刪除。

來源依連線 IP 或明確信任的代理所提供的玩家 IP 計算；同一對外 IP 的多人會共用來源及登入額度。玩家額度另依數字玩家 ID 計算。單次受保護讀取同時計入玩家及來源額度，開始登入同時計入登入及來源額度。文字編輯、本機預覽及草稿儲存不發出這些請求，不計入額度。

配額以 Redis 原子操作和 Redis 時間計算滑動視窗。超量回 `429` 與 `Retry-After`，不排隊等待配額、不自動重試。上游要求等待時全站共用冷卻；若上游 `429` 缺少有效等待時間，明確採 60 秒冷卻。Redis 故障回錯誤，不切換記憶體替代儲存或匿名查詢。Redis 應設定容量、持久化、ACL、跨主機 TLS 及監控，避免會逐出未到期配額或工作階段的策略。

## 工作階段與撤銷

Cookie 使用 `__Host-` 名稱、Secure、HttpOnly、SameSite=Lax 與 Path=/，不設定 Domain。一次性 `state` 必須符合短效 Cookie 的瀏覽器綁定。Cookie ID 使用雜湊索引；權杖只保存在後端。

登出驗證同源與 CSRF 後刪除本站工作階段。更新權杖與失敗撤銷都核對 revision 及鎖持有人，避免舊請求覆蓋或刪除新的工作階段。回傳資料前再次確認工作階段與帳號限制。其他分頁接到通知後取消舊查詢並重新確認；接收同步不再次廣播。已存草稿與面板仍可本機編輯。

在 osu! 官方撤銷授權後，本站會在下一次實際官方查詢回 `401` 時撤銷對應工作階段；不宣稱能在沒有官方查詢時即時得知官方撤銷。本站登出會立即使本站工作階段失效。

管理員可從頭像選單「管理中心 → 帳號管理」依 osu! 數字 ID 封鎖、填寫使用者可見的原因、解除封鎖或撤銷全部本站登入。封鎖後仍可登入及登出，但後端拒絕所有登入限定功能，前端顯示原因；本機編輯與訪客功能仍可使用。資料沿用現有 Redis namespace，見[管理中心](ADMIN_CONSOLE.md)。

## 紀錄與發布確認

管理員系統設定另需 ADMIN_OSU_USER_ID、UPDATE_SOCKET_PATH、WORKER_EVENTS_DIR 及獨立更新服務；設定步驟與正式環境驗證見 [管理員更新](ADMIN_UPDATES.md)。缺少新增的必要網站設定會明確停止啟動。

稽核紀錄包含時間、請求 ID、已驗證玩家 ID、操作、HTTP 結果、錯誤代碼、快取狀態、HTTP method、耗時及帳號管理目標 ID。應用程式不記錄授權碼、權杖、Cookie、草稿、封鎖原因本文或完整請求網址。反向代理和託管平台也須關閉 `/auth/` 查詢字串、Cookie 及 Authorization 的紀錄，避免外層服務額外保存敏感資料。

上線前依 `RELEASE_CHECKLIST.md` 驗證訪客、登入、拒絕授權、過期、登出、多分頁、429 及 Redis 故障，並使用真實帳號確認官方欄位。不可用假成功結果代替驗證。
