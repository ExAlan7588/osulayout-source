'use strict';

const { HttpError, HTTP } = require('./errors');
const CONTROL_TIMEOUT_MS = 45000;

function decode(response, resolve, reject) {
  const chunks = [];
  response.on('data', chunk => chunks.push(chunk));
  response.on('error', reject);
  response.on('end', () => {
    try {
      const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (response.statusCode !== HTTP.OK) {
        return reject(new HttpError(response.statusCode, value.error, { code: value.code }));
      }
      resolve(value);
    } catch (error) { reject(error); }
  });
}

function createUpdateControl({ socketPath, request }) {
  return command => new Promise((resolve, reject) => {
    const outgoing = request({
      socketPath, path: '/' + command.action, method: command.action === 'status' ? 'GET' : 'POST',
      signal: AbortSignal.timeout(CONTROL_TIMEOUT_MS), headers: {
        'X-Update-User': String(command.userId),
        ...(command.selection ? { 'X-Update-Selection': command.selection } : {}),
      },
    }, response => decode(response, resolve, reject));
    outgoing.on('error', error => reject(new HttpError(HTTP.UNAVAILABLE,
      '無法連線至更新服務：' + error.code + '。請檢查更新服務與通訊路徑。', { code: 'updater_unavailable' })));
    outgoing.end();
  });
}

module.exports = { createUpdateControl };
