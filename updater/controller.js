'use strict';

const { HttpError, HTTP } = require('../backend/errors');

function publicRelease(value) {
  if (!value) return null;
  const { version, revision, notes, publishedAt, url, selection } = value;
  return { version, revision, notes, publishedAt, url, selection, changelog: value.changelog ?? null };
}

function publicState(value) {
  const { job } = value;
  return {
    current: { version: value.current.version, revision: value.current.revision },
    candidate: publicRelease(value.candidate), checkedAt: value.checkedAt,
    available: Boolean(value.candidate && value.candidate.revision !== value.current.revision),
    canRollback: Boolean(value.recovery ?? value.previous),
    rollbackRevision: (value.recovery ?? value.previous)?.revision ?? null,
    recoveryRequired: Boolean(value.recovery),
    job: job ? { id: job.id, action: job.action, status: job.status, stage: job.stage,
      version: job.target?.version ?? job.release?.version, startedAt: job.startedAt,
      finishedAt: job.finishedAt, error: job.error, workers: job.workers } : null,
    history: value.history,
  };
}

class UpdateController {
  constructor({ state, store, github, execute, clock, random, report, onFatal }) {
    Object.assign(this, { state, store, github, execute, clock, random, report, onFatal });
    this.busy = false;
  }

  async save(value) { this.state = await this.store.save(value); }
  status() { return publicState(this.state); }

  async check() {
    if (this.busy) throw new HttpError(HTTP.UNAVAILABLE, '更新服務正在處理另一項操作。', { code: 'update_busy' });
    this.busy = true;
    try {
      const candidate = await this.github.latest();
      await this.save({ ...this.state, candidate, checkedAt: new Date(this.clock()).toISOString() });
      return this.status();
    } finally { this.busy = false; }
  }

  async selected(selection) {
    const candidate = this.state.candidate;
    if (!candidate || candidate.selection !== selection) throw new Error('Update selection changed; check releases again.');
    const release = await this.github.release(candidate.releaseId);
    if (release.selection !== selection) throw new Error('The selected GitHub release changed; check releases again.');
    return release;
  }

  async review(selection) {
    if (this.busy) throw new HttpError(HTTP.UNAVAILABLE, '更新服務正在處理另一項操作。', { code: 'update_busy' });
    this.busy = true;
    try {
      const release = await this.selected(selection);
      if (!release.changelog) throw new Error('此更新包未附更新紀錄快照，請使用新版工具重新打包。');
      return publicRelease(release);
    } finally { this.busy = false; }
  }

  async targetFor({ action, selection }) {
    if (action === 'install') {
      if (this.state.recovery) throw new Error('Inspect the failed deployment and restore the previous release before installing another version.');
      const release = await this.selected(selection);
      if (release.revision === this.state.current.revision) throw new Error('The selected revision is already deployed.');
      return { release, rollbackTarget: null };
    }
    const rollbackTarget = this.state.recovery ?? this.state.previous;
    if (!rollbackTarget) throw new Error('No previous release is available.');
    if (rollbackTarget.revision !== selection) throw new Error('The previous release changed; refresh its status before confirming.');
    return { release: null, rollbackTarget };
  }

  async start({ action, selection, userId }) {
    if (this.busy) throw new HttpError(HTTP.UNAVAILABLE, '更新服務正在處理另一項操作。', { code: 'update_busy' });
    this.busy = true;
    try {
      const { release, rollbackTarget } = await this.targetFor({ action, selection });
      const job = Object.freeze({ id: this.random(), action, userId, release, rollbackTarget,
        before: this.state.current, status: 'running', stage: 'preparing', startedAt: new Date(this.clock()).toISOString() });
      await this.save({ ...this.state, job });
      void this.run(job).catch(this.onFatal);
      return this.status();
    } catch (error) { this.busy = false; throw error; }
  }

  async stage(stage, details = {}) {
    const job = { ...this.state.job, ...details, stage };
    await this.save({ ...this.state, job, ...(details.switchStarted ? { recovery: job.before } : {}) });
  }

  async finish(job, result) {
    const completed = { ...this.state.job, status: 'complete', stage: 'complete',
      finishedAt: new Date(this.clock()).toISOString(), workers: result.workers };
    const history = [...this.state.history, { id: job.id, action: job.action, userId: job.userId,
      status: completed.status, version: result.target.version, revision: result.target.revision, finishedAt: completed.finishedAt }];
    const previous = job.before.revision === result.target.revision ? this.state.previous : job.before;
    await this.save({ ...this.state, current: result.target, previous, recovery: null, job: completed, history });
  }

  async run(job) {
    try {
      const result = await this.execute({ job, stage: (name, details) => this.stage(name, details) });
      await this.finish(job, result);
    } catch (error) {
      this.report(error);
      const failed = { ...this.state.job, status: 'failed', error: error.message, finishedAt: new Date(this.clock()).toISOString() };
      const history = [...this.state.history, { id: job.id, action: job.action, userId: job.userId,
        status: failed.status, version: failed.target?.version ?? job.release?.version,
        stage: failed.stage, error: failed.error, finishedAt: failed.finishedAt }];
      await this.save({ ...this.state, job: failed, history });
    } finally { this.busy = false; }
  }
}

module.exports = { UpdateController };
