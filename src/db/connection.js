const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

const dbPath = process.env.DB_FILE_PATH 
  ? path.resolve(process.env.DB_FILE_PATH)
  : path.join(__dirname, 'travel_planner.db');

// Ensure db directory exists
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

console.log(`[DB] Connecting to SQLite database at: ${dbPath}`);

const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('[DB] SQLite connection error:', err.message);
  } else {
    console.log('[DB] Connected to SQLite database.');
  }
});

// Enable foreign keys
db.run('PRAGMA foreign_keys = ON;');

/**
 * Execute a query returning rows (SELECT)
 */
function query(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) {
        console.error('[DB] Query error:', { sql, params, error: err.message });
        reject(err);
      } else {
        resolve({ rows, rowCount: rows.length });
      }
    });
  });
}

/**
 * Execute an INSERT / UPDATE / DELETE command
 */
function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function(err) {
      if (err) {
        console.error('[DB] Run error:', { sql, params, error: err.message });
        reject(err);
      } else {
        resolve({ lastID: this.lastID, changes: this.changes });
      }
    });
  });
}

/**
 * Execute a query returning a single row
 */
function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) {
        console.error('[DB] Get error:', { sql, params, error: err.message });
        reject(err);
      } else {
        resolve(row);
      }
    });
  });
}

/**
 * Check DB health
 */
async function checkHealth() {
  try {
    const row = await get('SELECT 1 as ok');
    return { status: 'healthy', ok: row ? row.ok === 1 : false };
  } catch (err) {
    return { status: 'unhealthy', error: err.message };
  }
}

/**
 * Close database connection
 */
function close() {
  return new Promise((resolve, reject) => {
    db.close((err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

module.exports = {
  db,
  query,
  run,
  get,
  checkHealth,
  close
};
