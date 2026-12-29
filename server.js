'use strict';

const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const { join } = require('node:path');
const { readBeatmapset } = require('./js/templates');
const { LOCAL_ORIGIN, descriptionOf } = require('./js/description');

const LOCAL = new URL(LOCAL_ORIGIN);
const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', md: 'text/plain', ogg: 'audio/ogg' };
const STATIC = /^\/(?:index\.html|README(?:\.en)?\.md|beatmark\.(?:svg|png)|guest-avatar\.png|(?:Ciallo|Meguru%20Ciallo)\.ogg|js\/[a-z-]+\.js|css\/[a-z-]+\.css|players\.example\.json)$/;
const API = /^\/api\/(description|beatmapsets)\/([1-9]\d*)$/;
const COVER = /^\/api\/cover\/([1-9]\d*)\/(card|fullsize)$/;
const COVER_FILES = { card: 'card@2x.jpg', fullsize: 'fullsize.jpg' };
const HTTP = { ok: 200, forbidden: 403, missing: 404, method: 405, failure: 500, upstream: 502 };

function sendJson(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(data));
}

async function serveBeatmap({ id, kind, response, loadPage }) {
  const request = new AbortController();
  response.once('close', () => request.abort());
  try {
    const page = await loadPage('https://osu.ppy.sh/beatmapsets/' + id, {
      redirect: 'error', signal: request.signal, headers: { Accept: 'text/html' },
    });
    if (!page.ok) {
      const error = page.status === HTTP.missing ? '找不到這張公開譜面，請確認網址或 ID。' : 'osu! 回應 HTTP ' + page.status;
      return sendJson(response, page.status, { error });
    }
    const set = readBeatmapset(await page.text());
    if (String(set.id) !== id || !Array.isArray(set.beatmaps)) throw new Error('回傳的譜面資料不正確。');
    sendJson(response, HTTP.ok, kind === 'description' ? descriptionOf(set, id) : set);
  } catch (error) {
    if (request.signal.aborted) return;
    console.error('osu! #' + id, error);
    const message = error.cause?.message ?? error.message;
    sendJson(response, HTTP.upstream, { error: '無法讀取這張譜面的說明：' + message });
  }
}

async function serveAsset(path, response) {
  if (!STATIC.test(path)) return sendJson(response, HTTP.missing, { error: '找不到檔案。' });
  try {
    const body = await readFile(join(__dirname, decodeURIComponent(path)));
    const contentType = MIME[path.split('.').at(-1)];
    response.writeHead(HTTP.ok, { 'Content-Type': contentType + '; charset=utf-8' });
    response.end(body);
  } catch (error) {
    console.error(path, error);
    sendJson(response, error.code === 'ENOENT' ? HTTP.missing : HTTP.failure, { error: '讀取檔案失敗。' });
  }
}

async function serveCover({ id, variant, response, loadPage }) {
  const request = new AbortController();
  response.once('close', () => request.abort());
  const url = 'https://assets.ppy.sh/beatmaps/' + id + '/covers/' + COVER_FILES[variant];
  try {
    const image = await loadPage(url, { redirect: 'error', signal: request.signal });
    if (!image.ok) return sendJson(response, image.status, { error: 'osu! 封面讀取失敗，HTTP ' + image.status });
    if (image.headers.get('content-type')?.split(';')[0] !== 'image/jpeg') {
      return sendJson(response, HTTP.upstream, { error: 'osu! 沒有回傳 JPEG 封面。' });
    }
    const body = Buffer.from(await image.arrayBuffer());
    response.writeHead(HTTP.ok, { 'Content-Type': 'image/jpeg' });
    response.end(body);
  } catch (error) {
    if (request.signal.aborted) return;
    console.error(url, error);
    sendJson(response, HTTP.upstream, { error: '無法連線到 osu! 官方封面站。' });
  }
}

function editorServer(loadPage) {
  return createServer((request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    const { host, origin } = request.headers;
    if (host !== LOCAL.host || (origin && origin !== 'null' && origin !== LOCAL_ORIGIN)) {
      return sendJson(response, HTTP.forbidden, { error: '僅供本機編輯器使用。' });
    }
    if (request.method !== 'GET') return sendJson(response, HTTP.method, { error: '只接受 GET。' });
    const match = API.exec(request.url);
    const cover = COVER.exec(request.url);
    if (!match && !cover) return serveAsset(request.url === '/' ? '/index.html' : request.url, response);
    if (origin === 'null') response.setHeader('Access-Control-Allow-Origin', 'null');
    if (cover) return serveCover({ id: cover[1], variant: cover[2], response, loadPage });
    return serveBeatmap({ kind: match[1], id: match[2], response, loadPage });
  });
}

if (require.main === module) {
  editorServer(fetch).listen(Number(LOCAL.port), LOCAL.hostname, () => {
    console.log('osu! Description 小幫手：' + LOCAL_ORIGIN + '/');
    console.log('使用網址預覽時，請保持此視窗開啟。按 Ctrl+C 可停止服務。');
  });
}

module.exports = { editorServer };
