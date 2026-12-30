'use strict';

const { HttpError, HTTP } = require('./errors');
const { releases } = require('./releases');

function createUpdateControl({ config, deployment, restart }) {
  if (!deployment) return () => {
    throw new HttpError(HTTP.UNAVAILABLE, '此環境未啟用網站更新。', { code: 'updates_disabled' });
  };
  const { root, state, save, finish } = deployment;
  const source = releases({ root, repository: config.repository, assets: config.assets });
  let busy = false;
  let candidate = null;
  let checkedAt = null;
  const status = () => ({
    current: state.current, checkedAt, available: Boolean(candidate),
    candidate: candidate && { ...candidate, changelog: true },
    canRollback: Boolean(state.previous), rollbackRevision: state.previous?.revision,
    rollbackVersion: state.previous?.version, job: state.job, history: state.history,
  });

  return async ({ action, selection, userId }) => {
    if (action === 'status') return status();
    if (busy || state.job?.status === 'running') {
      throw new HttpError(HTTP.CONFLICT, '目前有更新工作正在執行。', { code: 'update_busy' });
    }
    busy = true;
    try {
      if (action === 'check') {
        candidate = null;
        candidate = await source.check(state.current.revision);
        checkedAt = new Date().toISOString();
        return status();
      }
      const selected = action === 'rollback' ? state.previous : candidate;
      if (!selected || selection !== selected.revision) {
        throw new HttpError(HTTP.CONFLICT, '所選版本已變更，請重新檢查。', { code: 'release_changed' });
      }
      if (action === 'review') return candidate;
      const { version, revision } = selected;
      const job = { action, target: { version, revision }, version, revision, userId,
        status: 'running', stage: 'preparing', startedAt: new Date().toISOString() };
      save({ ...state, job });
      try {
        if (action === 'install') await source.prepare(revision);
        save({ ...state, job: { ...job, stage: 'switching' } });
      } catch (error) {
        finish('failed', '無法準備所選版本，網站仍使用原版本。');
        throw error;
      }
      // Stop accepting new work after the response. PM2 restarts only this app.
      setImmediate(restart);
      return status();
    } finally { busy = false; }
  };
}

module.exports = { createUpdateControl };
