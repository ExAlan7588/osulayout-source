'use strict';

const { HttpError, HTTP } = require('./errors');
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const SESSION_COOKIE = '__Host-osu_session';
const FLOW_COOKIE = '__Host-osu_flow';
const SECOND_MS = 1000;

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, letter => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[letter]);
}

function json(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(value));
}

function redirect(response, location) {
  response.writeHead(HTTP.REDIRECT, { Location: location });
  response.end();
}

function cookie(request, name) {
  const entries = (request.headers.cookie ?? '').split(';').map(entry => entry.trim());
  const matches = entries.filter(entry => entry.startsWith(name + '='));
  if (matches.length !== 1) return '';
  const value = matches[0].slice(name.length + 1);
  return TOKEN_PATTERN.test(value) ? value : '';
}

function setCookies(response, values) {
  response.setHeader('Set-Cookie', values.map(({ name, value, seconds }) =>
    name + '=' + value + '; Max-Age=' + seconds + '; Path=/; Secure; HttpOnly; SameSite=Lax'));
}

function securityHeaders(response, requestId) {
  const csp = [
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
    "img-src 'self' https: data: blob:", "media-src 'self' https: blob:",
    "font-src 'self' https: data:", "connect-src 'self' https:",
    'frame-src https://www.youtube.com https://www.youtube-nocookie.com',
    "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'self'",
  ].join('; ');
  response.setHeader('Cache-Control', 'private, no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('X-Frame-Options', 'DENY');
  response.setHeader('Content-Security-Policy', csp);
  response.setHeader('X-Request-Id', requestId);
}

function requireMethod(request, expected) {
  if (request.method !== expected) throw new HttpError(HTTP.METHOD_NOT_ALLOWED, '此路徑只接受 ' + expected + '。', { code: 'method_not_allowed' });
}

function requireEmptyBody(request) {
  const length = request.headers['content-length'];
  if (request.headers['transfer-encoding'] !== undefined || (length !== undefined && length !== '0')) {
    throw new HttpError(HTTP.BAD_REQUEST, '此操作不接受請求本文；更新來源只能在伺服器設定。', { code: 'unexpected_update_body' });
  }
}

async function enforceLimit(store, name, limit) {
  const retryAfter = store.limit(name, limit);
  if (retryAfter) throw new HttpError(HTTP.TOO_MANY_REQUESTS, '操作太頻繁，請於 ' + retryAfter + ' 秒後重試。', { code: 'rate_limited', retryAfter });
}

async function readBody(response, maxBytes) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > maxBytes) throw new HttpError(HTTP.UPSTREAM_FAILURE, '上游回應超過允許的大小。', { code: 'upstream_body_size' });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function retrySeconds(value, clock) {
  const seconds = Number(value);
  if (value && Number.isFinite(seconds) && seconds > 0) return Math.ceil(seconds);
  const date = Date.parse(value);
  if (Number.isFinite(date) && date > clock()) return Math.ceil((date - clock()) / SECOND_MS);
  return null;
}

module.exports = {
  escapeHtml, json, redirect, cookie, setCookies, securityHeaders, requireMethod, requireEmptyBody, enforceLimit, readBody,
  retrySeconds, TOKEN_PATTERN, SESSION_COOKIE, FLOW_COOKIE,
};
