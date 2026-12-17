import '../config/loadEnv';
import fs from 'fs';
import path from 'path';
import { Client } from 'pg';

/**
 * Applies migrations/*.sql in order, each once, each in its own transaction.
 *
 * Why not Prisma Migrate: the database belongs to Thali, and Prisma's schema diff
 * would treat Thali's tables as drift. Plain SQL only ever does what it says.
 */
async function main() {
  const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is not set');

  const dir = path.resolve(__dirname, '../../migrations');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort();

  const db = new Client({ connectionString });
  await db.connect();
  try {
    await db.query('CREATE SCHEMA IF NOT EXISTS notepad');
    await db.query(`CREATE TABLE IF NOT EXISTS notepad.migrations (
      name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);

    for (const file of files) {
      await db.query('BEGIN');
      try {
        // Held until commit, so two deploys starting together can't both apply it.
        await db.query('LOCK TABLE notepad.migrations IN EXCLUSIVE MODE');
        const done = await db.query('SELECT 1 FROM notepad.migrations WHERE name = $1', [file]);
        if (!done.rowCount) {
          await db.query(fs.readFileSync(path.join(dir, file), 'utf8'));
          await db.query('INSERT INTO notepad.migrations (name) VALUES ($1)', [file]);
        }
        await db.query('COMMIT');
        console.log(`${done.rowCount ? 'already applied' : 'applied'}: ${file}`);
      } catch (err) {
        await db.query('ROLLBACK');
        throw err;
      }
    }
  } finally {
    await db.end();
  }
}

main().catch(err => {
  console.error('Migration failed:', (err as Error).message);
  process.exit(1);
});
