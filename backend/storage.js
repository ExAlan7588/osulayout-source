'use strict';

const { transaction } = require('./database');
const SECOND = 1000;
const WINDOW = 60 * SECOND;
const DAY = 86400 * SECOND;
const AUDIT_PAGE = 250;

function createStorage({ db, config, clock }) {
  const lookup = db.prepare('SELECT value FROM documents WHERE name=? AND (expires_at IS NULL OR expires_at>?)');
  const put = db.prepare(`INSERT INTO documents VALUES(?,?,?) ON CONFLICT(name) DO UPDATE
    SET value=excluded.value, expires_at=excluded.expires_at`);
  const drop = db.prepare('DELETE FROM documents WHERE name=?');
  const raw = name => lookup.get(name, clock())?.value ?? null;
  const read = name => {
    const value = raw(name);
    return value === null ? null : JSON.parse(value);
  };
  const set = (name, value, seconds) => put.run(name, JSON.stringify(value), seconds === undefined ? null : clock() + seconds * SECOND);
  const expiry = db.prepare('SELECT expires_at FROM documents WHERE name=?');
  const remaining = name => Math.max(0, (expiry.get(name)?.expires_at ?? 0) - clock());
  const save = ({ name, value, revision }) => transaction(db, () => {
    const current = read(name);
    const expected = current === null ? (name.startsWith('cloud-sync:') ? null : 0) : current.revision;
    if (expected !== revision) return false;
    set(name, value);
    return true;
  });

  const consume = db.prepare(`DELETE FROM documents WHERE name=? AND expires_at>?
    AND json_extract(value,'$.binding')=? RETURNING 1`);
  const revoke = db.prepare(`DELETE FROM documents WHERE name=? AND json_extract(value,'$.revision')=?`);
  function session(id, update) {
    const name = 'session:' + id;
    return transaction(db, () => {
      const now = clock();
      const current = read(name);
      if (!current || current.absoluteAt <= now || current.idleAt <= now) return null;
      if (update && current.revision !== update.revision) return null;
      const value = update ? { ...current, ...update.patch } : current;
      value.idleAt = Math.min(value.absoluteAt, now + config.idleSeconds * SECOND);
      put.run(name, JSON.stringify(value), value.idleAt);
      return value;
    });
  }

  const windowStats = db.prepare('SELECT count(*) AS total, min(time_ms) AS first FROM requests WHERE scope=? AND time_ms>?');
  const recordRequest = db.prepare('INSERT INTO requests VALUES(?,?)');
  function limit(scope, max) {
    return transaction(db, () => {
      const now = clock();
      const { total, first } = windowStats.get(scope, now - WINDOW);
      if (total >= max) return Math.ceil((first + WINDOW - now) / SECOND);
      recordRequest.run(scope, now);
      return 0;
    });
  }
  const extend = db.prepare(`INSERT INTO documents VALUES(?, '1', ?) ON CONFLICT(name) DO UPDATE
    SET expires_at=max(documents.expires_at, excluded.expires_at)`);
  const auditDay = db.prepare(`INSERT INTO audit_days VALUES(?,?) ON CONFLICT(day) DO UPDATE SET expires_at=excluded.expires_at`);
  const auditEvent = db.prepare('INSERT INTO audit_events(day,value) VALUES(?,?)');
  const auditRows = db.prepare(`SELECT value FROM audit_events JOIN audit_days USING(day)
    WHERE day=? AND expires_at>? ORDER BY id LIMIT ? OFFSET ?`);
  const auditRange = ({ day, start, end }) => auditRows.all(day, clock(), end - start + 1, start).map(row => JSON.parse(row.value));
  function audit(event) {
    const day = event.time.slice(0, 10);
    transaction(db, () => {
      auditDay.run(day, clock() + config.auditDays * DAY);
      auditEvent.run(day, JSON.stringify(event));
    });
  }

  function purge() {
    const now = clock();
    transaction(db, () => {
      db.prepare('DELETE FROM documents WHERE expires_at<=?').run(now);
      db.prepare('DELETE FROM requests WHERE time_ms<=?').run(now - WINDOW);
      db.prepare('DELETE FROM audit_days WHERE expires_at<=?').run(now);
    });
  }
  purge();
  const cleanup = setInterval(purge, WINDOW).unref();
  return Object.freeze({
    raw, read, set, save, session, limit, audit, auditRange,
    close() { clearInterval(cleanup); db.close(); },
    health() { db.prepare('SELECT name FROM documents LIMIT 1').get(); },
    remove: name => drop.run(name).changes,
    takeState: (id, binding) => Boolean(consume.get('state:' + id, clock(), binding)),
    revoke: ({ id, revision }) => revoke.run('session:' + id, revision).changes,
    cooldown: name => Math.ceil(remaining('cooldown:' + name) / SECOND),
    setCooldown: (name, seconds) => extend.run('cooldown:' + name, clock() + seconds * SECOND),
    cacheInfo: name => ({ name, ttlSeconds: Math.ceil(remaining(name) / SECOND) || -2 }),
    clearCache: names => transaction(db, () => names.reduce((sum, name) => sum + drop.run(name).changes, 0)),
    sessions: userId => db.prepare(`SELECT value FROM documents WHERE name GLOB 'session:*' AND expires_at>?
      AND json_extract(value,'$.user.id')=?`).all(clock(), userId).map(row => JSON.parse(row.value)),
    blockedAccounts: () => db.prepare("SELECT name FROM documents WHERE name GLOB 'blocked:*' ORDER BY name").all()
      .map(row => row.name.slice('blocked:'.length)),
    block: ({ userId, previous, value }) => transaction(db, () => {
      const name = 'blocked:' + userId;
      if (raw(name) !== previous) return false;
      if (value === null) drop.run(name);
      else set(name, value);
      return true;
    }),
    auditDays: () => db.prepare('SELECT day FROM audit_days WHERE expires_at>? ORDER BY day DESC').all(clock()).map(row => row.day),
    auditLength: day => db.prepare(`SELECT count(*) AS count FROM audit_events JOIN audit_days USING(day)
      WHERE day=? AND expires_at>?`).get(day, clock()).count,
    *auditPages(day) {
      const events = db.prepare(`SELECT value FROM audit_events JOIN audit_days USING(day)
        WHERE day=? AND expires_at>? ORDER BY id`).iterate(day, clock());
      let page = [];
      for (const row of events) {
        page.push(JSON.parse(row.value));
        if (page.length === AUDIT_PAGE) { yield page; page = []; }
      }
      if (page.length) yield page;
    },
  });
}

module.exports = { createStorage };
