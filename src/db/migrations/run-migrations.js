/**
 * Database migration runner (SQLite version)
 */

const fs = require('fs');
const path = require('path');
const { db } = require('../connection');

function runMigrations() {
  return new Promise((resolve, reject) => {
    console.log('[DB] Running SQLite migrations...');
    const migrationPath = path.join(__dirname, '001_initial_schema.sql');
    const sql = fs.readFileSync(migrationPath, 'utf8');

    db.exec(sql, (err) => {
      if (err) {
        console.error('[DB] Migration failed:', err.message);
        reject(err);
      } else {
        console.log('[DB] SQLite migrations applied successfully!');
        resolve();
      }
    });
  });
}

if (require.main === module) {
  runMigrations()
    .then(() => {
      db.close();
    })
    .catch((err) => {
      console.error('[DB] Migration run command failed:', err.message);
      process.exit(1);
    });
}

module.exports = { runMigrations };
