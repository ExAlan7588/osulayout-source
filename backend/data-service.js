'use strict';

const { HttpError, HTTP } = require('./errors');
const { publicBeatmapset, publicDescription } = require('./public-data');
const POLL_MS = 100;
const LOCK_TIMEOUT_MULTIPLIER = 4;
const COVER_FILES = Object.freeze({ card: 'card@2x.jpg', fullsize: 'fullsize.jpg' });

class DataService {
  constructor({ config, store, upstream, sessions, clock, random, wait }) {
    Object.assign(this, { config, store, upstream, sessions, clock, random, wait });
  }

  async cached({ name, seconds, load, context }) {
    const saved = await this.store.readJson(name);
    if (saved !== null) { context.trace.record({ cache: 'hit' }); return saved; }
    const token = this.random();
    const lockMs = this.config.timeoutMs * LOCK_TIMEOUT_MULTIPLIER;
    if (!await this.store.lock(name, token, lockMs)) return this.waitForCache(name, context);
    try {
      const current = await this.store.readJson(name);
      if (current !== null) { context.trace.record({ cache: 'hit' }); return current; }
      context.trace.record({ cache: 'miss' });
      const value = await load();
      if (!await this.store.commit({ name, token, value, seconds })) {
        throw new HttpError(HTTP.UNAVAILABLE, '資料讀取逾時，請稍後重試。', { code: 'cache_lock_expired' });
      }
      return value;
    } finally {
      await this.store.unlock(name, token);
    }
  }

  async waitForCache(name, context) {
    const deadline = this.clock() + this.config.timeoutMs * LOCK_TIMEOUT_MULTIPLIER;
    context.trace.record({ cache: 'coalesced' });
    while (this.clock() < deadline) {
      await this.wait(POLL_MS);
      const value = await this.store.readJson(name);
      if (value !== null) return value;
      if (!await this.store.locked(name)) break;
    }
    throw new HttpError(HTTP.UNAVAILABLE, '同一份資料的查詢未完成，請稍後重試。', { code: 'shared_query_failed' });
  }

  async beatmapset(id, context) {
    return this.cached({
      name: 'public:v1:set:' + id, seconds: this.config.cacheSeconds, context,
      load: async () => {
        const authorized = await this.sessions.access(context.session);
        try {
          const raw = await this.upstream.api('/beatmapsets/' + id, authorized.access);
          await this.sessions.recheck(context.session);
          return publicBeatmapset(raw, id);
        } catch (error) {
          if (error.code === 'upstream_unauthorized') await this.store.revoke({ id: context.session.id, revision: authorized.revision });
          throw error;
        }
      },
    });
  }

  async load({ kind, id, variant, context }) {
    if (kind === 'description') return publicDescription(await this.beatmapset(id, context));
    if (kind === 'beatmapsets') return this.beatmapset(id, context);
    await this.beatmapset(id, context);
    return this.cached({
      name: 'public:v1:cover:' + id + ':' + variant, seconds: this.config.coverSeconds, context,
      load: async () => {
        const body = await this.upstream.cover(id, COVER_FILES[variant]);
        await this.sessions.recheck(context.session);
        return { image: body.toString('base64'), type: 'image/jpeg' };
      },
    });
  }
}

module.exports = { DataService };
