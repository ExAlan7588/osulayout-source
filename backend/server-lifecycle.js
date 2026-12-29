'use strict';

function createActivity() {
  const pending = new Set();
  return Object.freeze({
    track(task) {
      pending.add(task);
      void task.finally(() => pending.delete(task));
    },
    drain: () => Promise.all([...pending]),
  });
}

function closeHttp(server) {
  return new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  });
}

function bindLifecycle({ server, activity, client, runtime, onFailure, workerEvents }) {
  let closing;
  const shutdown = signal => {
    if (closing) return closing;
    console.log(JSON.stringify({ event: 'shutdown_started', signal }));
    closing = workerEvents.record('shutdownStartedAt').then(() => closeHttp(server))
      .then(() => activity.drain()).then(() => client.close()).then(() => workerEvents.record('shutdownCompleteAt'));
    void closing.then(() => {
      console.log(JSON.stringify({ event: 'shutdown_complete' }));
      if (runtime.connected) runtime.disconnect();
    }, error => {
      onFailure(error);
      client.destroy();
      if (runtime.connected) runtime.disconnect();
    });
    return closing;
  };
  runtime.on('SIGINT', () => { void shutdown('SIGINT'); });
  runtime.on('SIGTERM', () => { void shutdown('SIGTERM'); });
}

module.exports = { createActivity, bindLifecycle };
