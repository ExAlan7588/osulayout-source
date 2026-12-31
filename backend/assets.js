'use strict';

const { HttpError, HTTP } = require('./errors');
const { escapeHtml } = require('./http');
const { privacy } = require('./privacy');
const MIME = Object.freeze({ html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', ogg: 'audio/ogg' });
const ASSET = /^\/(?:index\.html|beatmark\.(?:svg|png)|guest-avatar\.png|(?:Ciallo|Meguru%20Ciallo)\.ogg|js\/[a-z-]+\.js|css\/[a-z-]+\.css)$/;

function versioned(html, revision) {
  if (!revision) return html;
  return html.replace(/((?:src|href)=")((?:js|css)\/[a-z-]+\.(?:js|css)|beatmark\.svg|guest-avatar\.png)"/g,
    (_, attribute, name) => attribute + '/assets/' + revision + '/' + name + '"');
}

function createAssets({ read, config }) {
  return async path => {
    if (path === '/privacy') return { type: 'text/html', body: versioned(privacy(config), config.revision) };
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
      body = versioned(body, config.revision);
    }
    return { type: MIME[file.split('.').at(-1)], body };
  };
}

module.exports = { createAssets };
