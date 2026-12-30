# 安全與專案來源

## 原作者維護的版本

| 項目 | 位置 |
| --- | --- |
| 網站 | [https://osulayout.com/](https://osulayout.com/) |
| 公開原始碼 | [ExAlan7588/osulayout-source](https://github.com/ExAlan7588/osulayout-source) |
| 維護者 | ExAlan7588 |
| 聯絡 | [維護者的 osu! 個人頁面](https://osu.ppy.sh/users/13495225) |

此表用來識別原作者維護的專案與網站。osu! Layout 是非官方工具，與 osu! 官方無隸屬或背書關係。

其他網域上的部署由各自營運者負責。相似網址、相同外觀、複製的來源聲明、HTTPS 鎖頭或 osu! 登入按鈕，都不能單獨證明是原作者維護或通過安全審查。核對瀏覽器網址列中的實際網域，並從已知的維護者管道開啟網站。

## osu! 登入

正常的授權流程會前往 osu.ppy.sh。本站不要求在編輯器中輸入 osu! 密碼、兩步驟驗證碼或 Client Secret。授權前確認網址、應用程式名稱及要求的權限；本站查詢功能使用 identify public。

第三方自行部署須註冊自己的 OAuth 應用程式及回呼網址，玩家授權的是該架站者的應用程式。即使授權頁來自真正的 osu!，也不表示 osu! 或原作者認可該第三方網站。自行部署步驟見[公開版設定](PUBLIC_DEPLOYMENT.md)。

## 發現可疑網站或下載

1. 不在可疑網站輸入密碼、授權帳號、匯入草稿或執行下載。記下完整網址、發現時間、畫面與具體行為；避免為蒐證而執行疑似惡意程式。
2. 經上表的固定聯絡方式通知維護者。提供可疑網域、畫面及問題描述即可，不傳送 Cookie、權杖、憑證或私人草稿。若問題出在本專案，也可循相同管道回報。
3. 若已提供 osu! 帳號授權，從真正的 osu! 帳號設定撤銷該應用程式；若曾將密碼填入可疑頁面，從 osu! 官方網站處理帳號安全。若執行過可疑下載，使用作業系統的安全工具檢查裝置。
4. 依實際問題向網站的主機商、網域註冊商或相關平台提交證據。不要僅因對方是合法的獨立部署，就將其當成仿冒或惡意程式檢舉。

| 平台 | 適用情況與通報說明 |
| --- | --- |
| [GitHub 冒用身分政策](https://docs.github.com/en/site-policy/acceptable-use-policies/github-impersonation) | GitHub 帳號或倉庫冒用身分，造成混淆或欺騙 |
| [GitHub 惡意程式政策](https://docs.github.com/en/site-policy/acceptable-use-policies/github-active-malware-or-exploits) | 利用 GitHub 支援實際惡意攻擊或散布惡意內容 |
| [Google 釣魚網站通報](https://safebrowsing.google.com/safebrowsing/report_phish/) | 疑似騙取登入或個人資料的網站 |
| [Cloudflare 濫用通報](https://www.cloudflare.com/trust-hub/reporting-abuse/) | 涉及其服務的釣魚、惡意程式或其他濫用問題 |

平台會依各自政策調查，通報不保證立即下架。只對可確認的事實提出申訴；主張著作權或其他權利時，應確認自己確實擁有該權利。

## 獨立部署與修改版

本專案依 [AGPL-3.0-or-later](../LICENSE) 提供。此來源聲明不撤回授權所賦予的使用、修改、部署及再散布權利；部署者仍須履行適用的署名、修改標示及對應原始碼提供義務。

獨立部署應清楚顯示自己的營運者、聯絡方式及修改版身分，避免把名稱、標誌或作者署名用成受到原作者背書的暗示。保留必要的著作權與素材聲明，並公開與該部署相符的程式來源。

部署者需自行保護網域、GitHub 帳號、OAuth Secret、SQLite、備份與更新設定。更新使用的公開倉庫由伺服器設定指定，網站上的操作不能改成任意來源；自架者可以在自己的伺服器設定自己的倉庫。完整流程見[管理員更新](ADMIN_UPDATES.md)。
