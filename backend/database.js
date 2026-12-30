'use strict';

const { DatabaseSync } = require('node:sqlite');
const { closeSync, openSync, statSync } = require('node:fs');
const { isAbsolute } = require('node:path');
const SCHEMA_VERSION = 1;

function transaction(db, run) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = run();
    db.exec('COMMIT');
    return result;
  } finally {
    if (db.isTransaction) db.exec('ROLLBACK');
  }
}

function initialize(file) {
  if (!isAbsolute(file)) throw new Error('請指定新資料庫的絕對路徑。');
  closeSync(openSync(file, 'wx', 0o600));
  const db = new DatabaseSync(file);
  try {
    transaction(db, () => db.exec(`
      CREATE TABLE documents (
        name TEXT PRIMARY KEY, value TEXT NOT NULL CHECK(json_valid(value)), expires_at INTEGER
      ) STRICT;
      CREATE INDEX document_expiry ON documents(expires_at) WHERE expires_at IS NOT NULL;
      CREATE TABLE requests (scope TEXT NOT NULL, time_ms INTEGER NOT NULL) STRICT;
      CREATE INDEX request_window ON requests(scope, time_ms);
      CREATE INDEX request_expiry ON requests(time_ms);
      CREATE TABLE audit_days (day TEXT PRIMARY KEY, expires_at INTEGER NOT NULL) STRICT;
      CREATE TABLE audit_events (
        id INTEGER PRIMARY KEY, day TEXT NOT NULL REFERENCES audit_days(day) ON DELETE CASCADE,
        value TEXT NOT NULL CHECK(json_valid(value))
      ) STRICT;
      CREATE INDEX audit_by_day ON audit_events(day, id);
      PRAGMA user_version = ` + SCHEMA_VERSION));
  } finally { db.close(); }
}

function openDatabase(file) {
  const info = statSync(file);
  if (!info.isFile() || info.size === 0 || (info.mode & 0o077)) {
    throw new Error('請指定有效且僅限擁有者讀寫的資料庫。');
  }
  const db = new DatabaseSync(file, { timeout: 5000 });
  if (db.prepare('PRAGMA user_version').get().user_version !== SCHEMA_VERSION) {
    db.close();
    throw new Error('資料庫版本與網站不符，已停止啟動。');
  }
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON');
  return db;
}

if (require.main === module) initialize(process.argv[2]);
module.exports = { initialize, openDatabase, transaction };
