'use strict';

const { once } = require('node:events');

function manageServer(server, storage, pending) {
  let closing = false;
  async function shutdown(reason) {
    if (closing) return;
    closing = true;
    console.log(JSON.stringify({ event: 'shutdown_started', reason }));
    const deadline = setTimeout(() => {
      console.error('請求未能在期限內結束，網站即將重新啟動。');
      process.exit(1);
    }, 45000);
    const closed = once(server, 'close');
    server.close();
    await closed;
    await Promise.all(pending);
    storage.close();
    clearTimeout(deadline);
    if (process.connected) process.disconnect();
    console.log(JSON.stringify({ event: 'shutdown_complete' }));
  }
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  return () => shutdown('update');
}

module.exports = { manageServer };
