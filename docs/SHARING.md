# 文字版分享預覽

首頁的初始 HTML 包含非空白 title、description、canonical，以及 og:type、og:url、og:site_name、og:title、og:description、og:locale 與 theme-color。這些資訊在伺服器回應中直接存在，不需要執行 JavaScript。

本次採文字版分享資訊，不設定 og:image，不提供分享圖片，也不加入大型圖片卡片標記。實際預覽樣式與是否顯示由分享平台決定。

預設網站網址是 https://osulayout.com/。使用 public-server.js 自行部署時，canonical 與 og:url 由已驗證的 PUBLIC_ORIGIN 置換；靜態部署者需自行修改 index.html 內的兩個預設網址。分享標題與說明固定使用繁體中文，與瀏覽器的語言偏好分開；使用者仍可切換介面語言。

部署後應讀取實際 HTTPS 首頁的原始回應，核對上述欄位與正式網址，再到目標平台貼連結驗證。平台可能保留既有預覽快取；本機完成不代表 Discord 已重新擷取或正式站已更新。

參考文件：[Open Graph protocol](https://ogp.me/) 與 [Discord link previews](https://docs.discord.com/developers/link-previews/overview)。
