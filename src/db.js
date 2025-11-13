const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

let dbInstance = null;

function ensureDirectoryExists(filePath) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function ensureDatabase(config) {
  if (dbInstance) {
    return dbInstance;
  }

  const dbPath = config.dbPath;
  ensureDirectoryExists(dbPath);

  dbInstance = new Database(dbPath);
  dbInstance.pragma('journal_mode = WAL');
  dbInstance.pragma('foreign_keys = ON');
  dbInstance.pragma(`busy_timeout = ${config.lockTimeoutMs || 60000}`);

  runMigrations(dbInstance);
  return dbInstance;
}

function runMigrations(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      payload TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      priority INTEGER NOT NULL DEFAULT 0,
      run_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      last_error TEXT,
      locked_at INTEGER,
      locked_by TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_jobs_status_runat
    ON jobs (status, run_at, priority DESC);
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_jobs_locked_by
    ON jobs (locked_by);
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS workers (
      id TEXT PRIMARY KEY,
      name TEXT,
      status TEXT NOT NULL,
      last_heartbeat INTEGER NOT NULL,
      stop_requested INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);
}

function getDb() {
  if (!dbInstance) {
    throw new Error('Database has not been initialized yet.');
  }
  return dbInstance;
}

function closeDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

function withTransaction(callback) {
  const db = getDb();
  const wrapped = db.transaction(callback);
  return wrapped();
}

module.exports = {
  ensureDatabase,
  getDb,
  closeDb,
  withTransaction,
};


