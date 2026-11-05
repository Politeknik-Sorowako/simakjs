import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as cbtSchema from '../models/cbt-schema';

/**
 * Instance Drizzle terdedikasi untuk Modul CBT (Computer-Based Test).
 *
 * Mengisolasi beban kueri berat dan write-heavy (autosave, heartbeat sync,
 * cheat logging) dari database operasional utama SIMAK (simak_vokasi).
 *
 * Jika CBT_DATABASE_URL tidak diset, otomatis fallback ke DATABASE_URL
 * agar lingkungan dev / pengujian lokal tetap berjalan seamless.
 */
const cbtDbUrl = process.env.CBT_DATABASE_URL || process.env.DATABASE_URL;

if (!cbtDbUrl) {
  throw new Error('CBT_DATABASE_URL or DATABASE_URL environment variable is required');
}

export const cbtPool = new Pool({
  connectionString: cbtDbUrl,
  max: Number(process.env.CBT_DB_POOL_MAX || 30),
  connectionTimeoutMillis: Number(process.env.CBT_DB_CONNECTION_TIMEOUT_MS || 5000),
  idleTimeoutMillis: Number(process.env.CBT_DB_IDLE_TIMEOUT_MS || 30000),
});

cbtPool.on('error', (err) => {
  console.error('[CBT-DB] Idle client error:', err.message);
});

export const cbtDb = drizzle(cbtPool, { schema: cbtSchema });
