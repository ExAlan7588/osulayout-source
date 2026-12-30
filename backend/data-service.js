'use strict';

const { HttpError, HTTP } = require('./errors');
const { publicBeatmapset, publicDescription } = require('./public-data');
const COVER_FILES = Object.freeze({ card: 'card@2x.jpg', fullsize: 'fullsize.jpg' });

class DataService {
  constructor({ config, store, upstream, sessions }) {
    Object.assign(this, { config, store, upstream, sessions });
  }

  loading = new Map();

  clearCache(names) {
    if (names.some(name => this.loading.has(name))) {
      throw new HttpError(HTTP.CONFLICT, '此譜面正有查詢進行中，請待查詢完成後再清除快取。', { code: 'cache_in_use' });
    }
    return this.store.clearCache(names);
  }

  async cached({ name, seconds, load, context }) {
    const saved = this.store.read(name);
    if (saved !== null) { context.trace.record({ cache: 'hit' }); return saved; }
    const pending = this.loading.get(name);
    if (pending) {
      context.trace.record({ cache: 'coalesced' });
      // A shared lookup may fail because the initiating session expired or was restricted.
      // Never forward that player's identity, restriction or login status to other callers.
      try { return await pending; } catch (cause) {
        if (!cause.restriction && !cause.userId && ![HTTP.UNAUTHORIZED, HTTP.FORBIDDEN].includes(cause.status)) throw cause;
        throw new HttpError(HTTP.UNAVAILABLE, '同一份資料的查詢未完成，請稍後重試。', { code: 'shared_query_failed', cause });
      }
    }
    context.trace.record({ cache: 'miss' });
    const query = load().then(value => {
      this.store.set(name, value, seconds);
      return value;
    });
    this.loading.set(name, query);
    try { return await query; } finally { this.loading.delete(name); }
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
          if (error.code === 'upstream_unauthorized') this.store.revoke({ id: context.session.id, revision: authorized.revision });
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
