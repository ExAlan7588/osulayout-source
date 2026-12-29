(function (global) {
  'use strict';

  const model = global.OsuCloudSyncModel;
  const PREFERENCE_KEY = 'osu-description-editor:cloud:preference:v1';
  const ACCOUNT_PREFIX = 'osu-description-editor:cloud:account:v1:';
  const DEBOUNCE_MS = 1500;
  const POLL_MS = 30000;

  class CloudSync {
    constructor({ access, bridge, storage, lock, changed, environment }) {
      Object.assign(this, { access, bridge, storage, lock, changed, environment });
      this.account = null;
      this.epoch = 0;
      this.state = { status: 'signed-out', enabled: false, busy: false };
      this.environment.setInterval(() => { if (!this.environment.document.hidden) this.automatic(); }, POLL_MS);
      this.environment.addEventListener('online', () => this.dirty());
      this.environment.addEventListener('storage', event => this.storageChanged(event));
    }

    preference() {
      const raw = this.storage.getItem(PREFERENCE_KEY);
      if (raw === null) return null;
      const value = JSON.parse(raw);
      if (!Number.isSafeInteger(value.userId) || typeof value.enabled !== 'boolean') throw new Error('Invalid cloud preference.');
      return value;
    }

    metadata() {
      const raw = this.storage.getItem(ACCOUNT_PREFIX + this.account.id);
      if (raw === null) return null;
      const value = JSON.parse(raw);
      model.validateBaseline(value);
      return value;
    }

    update(patch) {
      this.state = { ...this.state, ...patch };
      this.changed(this.state);
    }

    session(state) {
      const account = state.authenticated && !state.local && !state.restriction ? state.user : null;
      if (this.sameSession(account, state)) return;
      this.hasSession = true;
      this.local = Boolean(state.local);
      this.restrictionReason = state.restriction?.reason ?? '';
      this.epoch++;
      this.account = account;
      this.environment.clearTimeout(this.timer);
      this.rejected = new Set();
      this.recreate = false;
      if (!account) return this.update({ status: state.restriction ? 'restricted' : state.local ? 'local' : 'signed-out',
        error: state.restriction?.reason ?? '', enabled: false, busy: false, conflicts: [] });
      try { this.resume(account); } catch (error) { this.fail(error); }
    }

    sameSession(account, state) {
      return this.hasSession && this.account?.id === account?.id && this.local === Boolean(state.local) &&
        this.restrictionReason === (state.restriction?.reason ?? '');
    }

    resume(account) {
      const preference = this.preference();
      const enabled = preference?.userId === account.id && preference.enabled;
      this.update({ status: enabled ? 'pending' : 'disabled', enabled: Boolean(enabled), busy: false, conflicts: [], error: '' });
      if (enabled) void this.synchronize();
    }

    storageChanged(event) {
      if (event.storageArea !== this.storage) return;
      if (event.key === PREFERENCE_KEY) {
        try {
          const preference = this.preference();
          const enabled = preference?.userId === this.account?.id && preference?.enabled;
          if (Boolean(enabled) !== this.state.enabled) {
            this.epoch++;
            this.recreate = Boolean(enabled);
            this.update({ enabled: Boolean(enabled), busy: false, status: enabled ? 'pending' : 'disabled', conflicts: [] });
          }
        } catch (error) { this.fail(error); }
      }
      if (event.key === null || event.key?.startsWith('osu-description-editor:')) this.dirty();
    }

    setEnabled(enabled) {
      if (!this.account) throw new Error('Sign in before enabling cloud sync.');
      this.storage.setItem(PREFERENCE_KEY, JSON.stringify({ userId: this.account.id, username: this.account.username, enabled }));
      this.epoch++;
      this.recreate = enabled;
      this.environment.clearTimeout(this.timer);
      this.update({ enabled, status: enabled ? 'pending' : 'disabled', busy: false, error: '', conflicts: [] });
      if (enabled) void this.synchronize();
    }

    dirty() {
      if (!this.state.enabled || this.state.status === 'error' || this.state.conflicts?.length) return;
      this.dirtyVersion = (this.dirtyVersion ?? 0) + 1;
      if (!this.state.busy) this.update({ status: 'pending' });
      this.environment.clearTimeout(this.timer);
      this.timer = this.environment.setTimeout(() => this.automatic(), DEBOUNCE_MS);
    }

    automatic() {
      if (this.state.enabled && !this.state.busy && this.state.status !== 'error' && !this.state.conflicts?.length) {
        void this.synchronize();
      }
    }

    active(epoch) { return this.epoch === epoch && this.account !== null && this.state.enabled; }

    fail(error) {
      this.update({ status: 'error', busy: false, error: error.message });
    }

    async synchronize() {
      if (!this.account || !this.state.enabled || this.state.busy) return;
      const epoch = this.epoch;
      const version = this.dirtyVersion;
      this.update({ status: 'syncing', busy: true, error: '', conflicts: [] });
      try {
        await this.lock(async () => { if (this.active(epoch)) await this.exchange(epoch); });
        if (!this.active(epoch)) return;
        this.update({ busy: false });
        if (version !== this.dirtyVersion && !this.state.conflicts?.length) this.dirty();
      } catch (error) { if (this.active(epoch)) this.fail(error); }
    }

    async exchange(epoch) {
      const remote = model.validateEnvelope(await this.access.cloudSync());
      if (!this.active(epoch)) return;
      const previous = this.metadata();
      if (remote.cleared && !this.recreate) {
        this.setEnabled(false);
        this.update({ status: 'deleted-elsewhere' });
        return;
      }
      const local = this.bridge.capture({ remote: remote.snapshot, first: previous === null });
      const baseVersions = remote.cleared ? [] : previous?.versions ?? [];
      const merged = model.mergeSnapshots({ baseVersions, local: local.snapshot, remote: remote.snapshot });
      const snapshot = { ...merged, records: merged.records.filter(record => !this.rejected.has(record.version)) };
      const conflicts = model.playerVariants(snapshot);
      if (conflicts.length > 1) {
        this.update({ status: 'conflict', conflicts, busy: false });
        return;
      }
      const envelope = model.same(snapshot, remote.snapshot) ? remote : model.validateEnvelope(await this.access.cloudSync({
        method: 'PUT', revision: remote.revision, snapshot,
      }));
      if (!this.active(epoch)) return;
      this.bridge.apply({ ...local, snapshot: envelope.snapshot });
      this.storage.setItem(ACCOUNT_PREFIX + this.account.id, JSON.stringify(model.baselineOf(envelope)));
      this.rejected = new Set();
      this.recreate = false;
      const counts = new Map();
      for (const record of snapshot.records.filter(record => record.group !== 'players')) counts.set(record.id, (counts.get(record.id) ?? 0) + 1);
      this.update({ status: 'synced', updatedAt: envelope.updatedAt, conflicts: [],
        draftConflicts: [...counts.values()].filter(count => count > 1).length });
    }

    resolvePlayers(version) {
      if (!this.state.conflicts?.some(record => record.version === version)) throw new Error('Invalid player conflict selection.');
      this.rejected = new Set(this.state.conflicts.filter(record => record.version !== version).map(record => record.version));
      void this.synchronize();
    }

    async deleteCloud() {
      this.setEnabled(false);
      const epoch = this.epoch;
      this.update({ busy: true });
      try {
        await this.lock(async () => {
          const remote = model.validateEnvelope(await this.access.cloudSync());
          if (epoch !== this.epoch || !this.account) return;
          const empty = model.validateEnvelope(await this.access.cloudSync({ method: 'DELETE', revision: remote.revision, snapshot: model.empty() }));
          if (epoch !== this.epoch || !this.account) return;
          this.storage.removeItem(ACCOUNT_PREFIX + this.account.id);
          this.update({ status: 'deleted', updatedAt: empty.updatedAt, busy: false });
        });
      } catch (error) { if (epoch === this.epoch) this.fail(error); }
    }
  }

  global.OsuCloudSync = CloudSync;
})(window);
