import fs from 'fs';
import path from 'path';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA_DIR = path.join(ROOT, '.pglite-data');
const MIGRATION_PATH = path.join(ROOT, 'prisma', 'migrations', '20261218000000_init', 'migration.sql');
const PORT = Number(process.env.POSTGRES_PORT || 5432);

export async function startLocalPostgres() {
  const db = new PGlite(DATA_DIR);
  await db.waitReady;

  const check = await db.query(`SELECT to_regclass('public."User"') AS tbl`);
  if (!check.rows[0]?.tbl) {
    console.log('[local-db] Initializing PeopleCore schema in PGlite...');
    let sql = fs.readFileSync(MIGRATION_PATH, 'utf8');
    // PGlite without pgvector extension: safely strip CREATE EXTENSION vector and map vector(384) -> TEXT
    sql = sql
      .replace(/CREATE EXTENSION IF NOT EXISTS "vector";/g, '-- pgvector optional in local mode')
      .replace(/vector\(384\)/g, 'TEXT');
    await db.exec(sql);
    console.log('[local-db] Schema created.');
  }

  const server = new PGLiteSocketServer({
    db,
    host: '127.0.0.1',
    port: PORT,
    maxConnections: 30,
  });

  await server.start();
  console.log(`[local-db] PostgreSQL wire server listening on 127.0.0.1:${PORT}`);
  return { db, server };
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  startLocalPostgres().catch((err) => {
    console.error('[local-db] Failed to start:', err);
    process.exit(1);
  });
}

