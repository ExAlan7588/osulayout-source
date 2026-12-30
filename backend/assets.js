'use strict';

const { HttpError, HTTP } = require('./errors');
const MIME = Object.freeze({ html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', ogg: 'audio/ogg' });
const ASSET = /^\/(?:index\.html|beatmark\.(?:svg|png)|guest-avatar\.png|(?:Ciallo|Meguru%20Ciallo)\.ogg|js\/[a-z-]+\.js|css\/[a-z-]+\.css)$/;

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, letter => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[letter]);
}

function privacy(config) {
  const contactLabel = escapeHtml(config.contact);
  const contact = config.contact.startsWith('https://') ? '<a href="' + contactLabel + '">' + contactLabel + '</a>' : contactLabel;
  return '<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
    '<title>隱私與使用限制</title><body><main><h1>隱私與使用限制</h1>' +
    '<p>草稿、名單和個人範本先儲存在目前瀏覽器。登入並啟用「帳號雲端同步」後，草稿、區塊設定、歷史版本、個人範本及常用玩家會上傳至本站，依 osu! 數字玩家 ID 保存，供其他已登入的裝置同步。</p>' +
    '<p>雲端資料不隨登出或工作階段到期刪除。可在帳號選單的「帳號雲端同步」暫停同步或刪除該帳號的雲端內容；刪除後保留不含內容的修訂標記，避免舊裝置自動重建資料。瀏覽器副本會保留，伺服器備份的保留方式請向營運者查詢。</p>' +
    '<p>登入時，本站向 osu! 取得數字玩家 ID 與名稱，並在伺服器保管授權權杖。Cookie 僅用於工作階段與登入驗證。</p>' +
    '<p>操作紀錄包含時間、請求識別碼、玩家 ID、操作種類、結果、限流原因、快取狀態、請求方法、耗時及帳號管理的目標玩家 ID。紀錄依 UTC 日分組，該日最後一次寫入後保留 ' + config.auditDays +
    ' 天再自動刪除。來源位址僅雜湊後暫存於限流計數，不寫入操作紀錄。</p>' +
    '<p>每位玩家每分鐘最多 ' + config.userLimit + ' 次線上讀取；每個來源每分鐘最多 ' + config.sourceLimit +
    ' 次動態請求及 ' + config.loginLimit + ' 次登入；全站每 60 秒最多 ' + config.apiLimit + ' 次官方 API 查詢。</p>' +
    '<p>登入與線上查詢會連線至 osu!。顯示外部媒體會連線到對應網站。本站不代為發布或修改 osu! 資料。</p>' +
    '<p>管理員可限制帳號使用登入限定功能並保存限制原因；受限帳號仍可登入、登出及使用本機編輯，操作受限功能時會顯示原因。管理員可查看帳號登入及同步資料的時間、大小與數量等管理資訊；管理中心不提供讀取私人草稿內容的操作。</p>' +
    '<p>資料查詢、紀錄查閱、刪除及限制申訴請聯絡：' + contact + '</p><a href="/">回編輯器</a></main></body></html>';
}

function createAssets({ read, config }) {
  return async path => {
    if (path === '/privacy') return { type: 'text/html', body: privacy(config) };
    const file = path === '/' ? '/index.html' : path;
    if (!ASSET.test(file) || file === '/js/local-access.js') throw new HttpError(HTTP.NOT_FOUND, '找不到檔案。', { code: 'asset_not_found' });
    let body;
    try { body = await read(decodeURIComponent(file)); } catch (error) {
      if (error.code === 'ENOENT') throw new HttpError(HTTP.NOT_FOUND, '找不到檔案。', { code: 'asset_not_found' });
      throw error;
    }
    if (file === '/index.html') {
      body = body.toString('utf8').replace('src="js/local-access.js"', 'src="js/access.js"')
        .replace('id="sourceLink" href="README.md"', 'id="sourceLink" href="/source"')
        .replace('rel="canonical" href="https://osulayout.com/"', 'rel="canonical" href="' + escapeHtml(config.origin) + '/"')
        .replace('property="og:url" content="https://osulayout.com/"', 'property="og:url" content="' + escapeHtml(config.origin) + '/"')
        .replace('property="og:image" content="https://osulayout.com/beatmark.png"', 'property="og:image" content="' + escapeHtml(config.origin) + '/beatmark.png"');
      if (config.revision) {
        body = body.replace(/((?:src|href)=")((?:js|css)\/[a-z-]+\.(?:js|css)|beatmark\.svg|guest-avatar\.png)"/g,
          (_, attribute, name) => attribute + '/assets/' + config.revision + '/' + name + '"');
      }
    }
    return { type: MIME[file.split('.').at(-1)], body };
  };
}

module.exports = { createAssets };
