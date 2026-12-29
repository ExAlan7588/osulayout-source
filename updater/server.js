'use strict';

const { json, requireMethod, requireEmptyBody } = require('../backend/http');
const { HttpError, HTTP } = require('../backend/errors');
const { OWNER_ONLY_FILE } = require('./config');
const PATHS = Object.freeze(['/status', '/check', '/review', '/install', '/rollback']);

function createHandler({ config, controller, report }) {
  return async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    try {
      if (request.headers['x-update-user'] !== String(config.adminUserId)) {
        throw new HttpError(HTTP.FORBIDDEN, '管理員身分驗證失敗。', { code: 'admin_required' });
      }
      if (!PATHS.includes(request.url)) throw new HttpError(HTTP.NOT_FOUND, '找不到更新操作。', { code: 'update_route_not_found' });
      requireMethod(request, request.url === '/status' ? 'GET' : 'POST');
      requireEmptyBody(request);
      let value;
      if (request.url === '/status') value = controller.status();
      else if (request.url === '/check') value = await controller.check();
      else if (request.url === '/review') value = await controller.review(request.headers['x-update-selection']);
      else value = await controller.start({ action: request.url.slice(1),
        selection: request.headers['x-update-selection'], userId: config.adminUserId });
      json(response, HTTP.OK, value);
    } catch (error) {
      report(error);
      json(response, error.status ?? HTTP.UNAVAILABLE, { error: error.message, code: error.code ?? 'update_failed' });
    }
  };
}

async function listen({ config, controller, createServer, fs, report }) {
  const server = createServer(createHandler({ config, controller, report }));
  server.requestTimeout = config.requestTimeoutMs;
  server.headersTimeout = config.requestTimeoutMs;
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.socketPath, resolve);
  });
  await fs.chmod(config.socketPath, OWNER_ONLY_FILE);
  server.on('error', report);
  return server;
}

module.exports = { listen };
