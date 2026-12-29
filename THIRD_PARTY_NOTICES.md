# 第三方來源與授權

[譜面說明編輯器](README.md)由 ExAlan7588 維護，專案程式碼採 [AGPL-3.0-or-later](LICENSE)。以下分列實際隨專案散布的內容與執行時連線的服務。第三方權利聲明以各自的授權原文為準。

## 隨專案散布

### osu! 訪客預設頭像

Copyright (c) ppy Pty Ltd <contact@ppy.sh>

[guest-avatar.png](guest-avatar.png) 未修改地取自 [ppy/osu-web 的 avatar-guest@2x.png](https://github.com/ppy/osu-web/blob/415642a1749946fb78b9eea71f7ced07c72b1c94/public/images/layout/avatar-guest%402x.png)。來源版本為 415642a1749946fb78b9eea71f7ced07c72b1c94。上游 [README 授權說明](https://github.com/ppy/osu-web/blob/415642a1749946fb78b9eea71f7ced07c72b1c94/README.md#licence) 將程式、設計及美術素材納入 AGPL-3.0-or-later；本專案使用相同授權並保留出處。圖片由本站提供，不額外連線至 osu! 載入。此授權不授予 osu! 或 ppy 商標的使用權。

### osu! 網頁預覽樣式

Copyright (c) ppy Pty Ltd <contact@ppy.sh>

[css/osu-preview.css](css/osu-preview.css) 改寫自 [ppy/osu-web](https://github.com/ppy/osu-web#licence)。上游在 [README](https://github.com/ppy/osu-web/blob/master/README.md) 指定 AGPL-3.0-or-later，授權全文見[上游 LICENCE](https://github.com/ppy/osu-web/blob/master/LICENCE) 及[本專案 LICENSE](LICENSE)。

| 上游檔案 | 在編輯器中的用途 |
| --- | --- |
| [bbcode.less](https://github.com/ppy/osu-web/blob/master/resources/css/bbcode.less) | BBCode 的文字、列表、連結、圖片等預覽樣式 |
| [bbcode-spoilerbox.less](https://github.com/ppy/osu-web/blob/master/resources/css/bem/bbcode-spoilerbox.less) | 可展開及收合的說明區塊 |
| [beatmapset-info.less](https://github.com/ppy/osu-web/blob/master/resources/css/bem/beatmapset-info.less) | 譜面頁說明欄的版面與字級 |
| [colors.less](https://github.com/ppy/osu-web/blob/master/resources/css/colors.less) | 譜面頁配色 |

ExAlan7588 於 2026 年 12 月將相關 LESS 規則改為獨立 CSS，調整選擇器、色彩與排版，供完整、網頁與手機三種本機預覽共用。

### Nunito 拉丁字型

Copyright 2014 The Nunito Project Authors ([googlefonts/nunito](https://github.com/googlefonts/nunito))

[css/nunito.css](css/nunito.css) 內嵌 [Nunito](https://github.com/googlefonts/nunito) 的 [WOFF2 拉丁字型](https://fonts.gstatic.com/s/nunito/v32/XRXV3I6Li01BKofINeaB.woff2)。字型採 [SIL Open Font License 1.1](https://github.com/googlefonts/nunito/blob/main/OFL.txt)。完整聲明與授權已附在 CSS 開頭，重新打包時請一併保留。其他列於字型清單的系統字型未隨本專案提供。

### 工具列的 SVG 圖示

[index.html](index.html) 將圖示整合為行內 SVG 符號，調整部分路徑寫法、大小與筆畫。以下按可核對的圖形列出來源與授權。這些聲明不涵蓋獨立的 [beatmark.svg](beatmark.svg) 專案標誌。

| 來源 | 對照範例 | 授權與隨附原文 |
| --- | --- | --- |
| [Feather](https://github.com/feathericons/feather) · Cole Bemis | [link](https://github.com/feathericons/feather/blob/main/icons/link.svg) 和 [image](https://github.com/feathericons/feather/blob/main/icons/image.svg) 對應 `i-link`、`i-image` | [MIT](licenses/Feather.txt) |
| [Lucide](https://github.com/lucide-icons/lucide) · Lucide Icons and Contributors | [user](https://github.com/lucide-icons/lucide/blob/0.268.0/icons/user.svg) 對應 `i-user`，部分圖形與 Feather 共用 | [ISC 及上游列明的 Feather MIT 聲明](licenses/Lucide.txt) |

## 執行時載入或連結的內容

登入後的玩家頭像由 a.ppy.sh 載入；個人 Banner 使用登入身分回應中通過校驗的 osu! 官方圖片網址，可能連線至 osu.ppy.sh 或其 ppy.sh 圖片來源。本站只保存顯示所需的封面網址，開啟選單不會增加官方 API 查詢。玩家上傳圖片的權利仍屬原權利人。

更新工具使用 [node-tar](https://github.com/isaacs/node-tar) 8.2.3 讀寫與驗證執行包，套件採 Blue Oak Model License 1.0.0；授權原文見 [licenses/Tar.txt](licenses/Tar.txt)，安裝的 npm 套件亦保留其授權聲明。此依賴只處理封裝，不會載入外部媒體。

以下服務及其圖片檔案未打包在編輯器中。產出的 BBCode 可包含圖片網址，發表後仍需原站提供圖片。轉載、下載再散布或商業使用前，應核對各素材的權利與適用條件。

| 來源 | 用途與資料流 |
| --- | --- |
| [osu! wiki 固定色難度圖示](https://github.com/ppy/osu-wiki/tree/master/wiki/shared/diff) | `osu.ppy.sh/wiki/images/shared/diff/` 提供灰色 NA 與固定色徽章。[wiki 授權說明](https://github.com/ppy/osu-wiki#licence)指出多數內容採 [CC BY-NC 4.0](https://github.com/ppy/osu-wiki/blob/master/LICENCE.md)，個別素材若另有標示則依該標示 |
| [hiderikzki/osu-difficulty-icons](https://github.com/hiderikzki/osu-difficulty-icons) | 由 GitHub 載入預先繪製的星級 PNG。上游儲存庫附 [GPL-3.0](https://github.com/hiderikzki/osu-difficulty-icons/blob/main/LICENSE) |
| [osu! 難度圖示產生器](https://exalan7588.github.io/osu-diff-icon-generator/) | 說明頁提供的外部工具連結，使用者自行下載及上傳成品 |
| `osu.ppy.sh`、`assets.ppy.sh` | 本機服務讀取公開頁面與指定封面；公開版經後端使用 osu! OAuth 與官方 API v2，圖片請求不附權杖。編輯器也會顯示公開圖片直連及玩家個人頁連結。已移除匿名鏡像查詢。內容權利屬各權利人 |
| YouTube、使用者填入的圖片和音訊網站 | [預覽器](js/bbcode.js)依內容載入外部媒體。該網站可能取得使用者的連線資訊 |

公開後端使用 `redis` npm 套件及其鎖定依賴，套件個別授權隨安裝內容提供。資料流及部署要求見[公開版設定](docs/PUBLIC_DEPLOYMENT.md)，設計依據見[登入與防濫用規劃](docs/AUTH_PLAN.md)與 [osu! API 使用條款](https://osu.ppy.sh/docs/#terms-of-use)。正式 OAuth 尚未設定，未完成真實帳號驗證。
