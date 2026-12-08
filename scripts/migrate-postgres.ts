import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { PostgresStore, type PgPool, type ArchiveKind } from '../server/cloud/postgres.ts';
import { collectionNames } from '../server/db/schema.ts';
import { SqliteStore, inspectState, validateDatabase } from '../server/db/store.ts';
import { createCloudBackup, restoreCloudBackup } from './cloud-database.ts';

/** One-time move of a local SQLite database (DATA_DIR/orbit.sqlite) into an empty
 * PostgreSQL database for a self-hosted server. Uploaded files stay where they are
 * (DATA_DIR/files), so the PostgreSQL server must use the same DATA_DIR. The SQLite
 * file is only read, never changed or removed: it remains the rollback copy. */
type Archive = { kind: ArchiveKind; key: string; payload: unknown };
export interface MigrationReport {
  dryRun: boolean;
  source: { path: string; collections: Record<string, number>; anomalies: number; archives: Record<string, number> };
  files: { managed: number; missing: string[] };
  target: { initialized: boolean; empty: boolean };
  migrated: boolean;
  verified?: boolean;
  /** Each blocks the move. */
  problems: string[];
  warnings: string[];
}
// SQLite-only bookkeeping that has no meaning in PostgreSQL; the signing key moves separately.
const LOCAL_METADATA = new Set(['jwt_secret', 'newest_first_ordinals_v1']);
const archiveTables: Array<[ArchiveKind, string]> = [['quarantine', 'quarantine'], ['legacy_allowlist', 'legacy_allowlist'], ['import_sources', 'import_sources']];

function canonical(value: any): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  return JSON.stringify(value);
}
function readSource(sqlitePath: string): { state: any; archives: Archive[]; secret: string | null } {
  if (!fs.existsSync(sqlitePath)) throw new Error('No SQLite database at ' + sqlitePath + '. Set DATA_DIR to the folder that holds orbit.sqlite.');
  validateDatabase(sqlitePath);
  const store = new SqliteStore(sqlitePath);
  let state: any;
  try { state = store.loadState(); } finally { store.close(); }
  const db = new DatabaseSync(sqlitePath, { readOnly: true }), archives: Archive[] = [];
  try {
    for (const [kind, table] of archiveTables) for (const row of db.prepare(`SELECT * FROM "${table}"`).all() as any[]) {
      const key = String(Object.values(row)[0]);
      archives.push({ kind, key, payload: { ...row } });
    }
    let secret: string | null = null;
    for (const row of db.prepare('SELECT key,value FROM metadata').all() as any[]) {
      if (row.key === 'jwt_secret') secret = /^[a-f0-9]{96}$/.test(row.value) ? row.value : null;
      else if (!LOCAL_METADATA.has(row.key)) archives.push({ kind: 'legacy_metadata', key: String(row.key), payload: { value: row.value } });
    }
    return { state: JSON.parse(JSON.stringify(state)), archives, secret };
  } finally { db.close(); }
}
async function targetStatus(pool: PgPool): Promise<{ initialized: boolean; empty: boolean }> {
  const exists = (await pool.query("SELECT to_regclass('orbit_records') AS records, to_regclass('orbit_archives') AS archives, to_regclass('orbit_properties') AS properties")).rows[0];
  if (!exists?.records) return { initialized: false, empty: true };
  const records = Number((await pool.query('SELECT count(*) AS n FROM orbit_records')).rows[0].n);
  const archives = exists.archives ? Number((await pool.query('SELECT count(*) AS n FROM orbit_archives')).rows[0].n) : 0;
  // A server that started once against the empty database stores only default settings.
  const properties = exists.properties ? (await pool.query('SELECT key,payload FROM orbit_properties')).rows : [];
  const customized = properties.some((row: any) => row.key !== 'settings' || canonical(row.payload) !== canonical({ theme: 'dark', require2FA: false }));
  return { initialized: true, empty: records === 0 && archives === 0 && !customized };
}

export async function migrateSqliteToPostgres(options: { sqlitePath: string; dataDir: string; pool: PgPool; dryRun: boolean }): Promise<MigrationReport> {
  const { state, archives, secret } = readSource(options.sqlitePath);
  const inspection = inspectState(state);
  const managed = [...state.files, ...state.fileVersions].filter((row: any) => row?.managed && row?.storageBackend !== 'vercel-blob' && typeof row.storageKey === 'string');
  const missing = managed.filter((row: any) => !fs.existsSync(path.join(options.dataDir, 'files', 'blobs', row.storageKey))).map((row: any) => row.id);
  const report: MigrationReport = {
    dryRun: options.dryRun,
    source: { path: options.sqlitePath, collections: Object.fromEntries(collectionNames.map(name => [name, state[name].length])), anomalies: inspection.issues.length,
      archives: Object.fromEntries(['quarantine', 'legacy_allowlist', 'import_sources', 'legacy_metadata'].map(kind => [kind, archives.filter(row => row.kind === kind).length])) },
    files: { managed: managed.length, missing },
    target: await targetStatus(options.pool), migrated: false, problems: [], warnings: [],
  };
  if (inspection.issues.length) report.problems.push(`The SQLite data has ${inspection.issues.length} identity/relation anomalies; repair them (npm run db) before moving it.`);
  if (!report.target.empty) report.problems.push('The PostgreSQL database already holds data; the move only writes into an empty database.');
  if (missing.length) report.problems.push(`${missing.length} uploaded file(s) are missing from ${path.join(options.dataDir, 'files', 'blobs')}; their records would point at nothing.`);
  if (!secret) report.warnings.push('The SQLite database has no valid signing key; every user will have to sign in again.');
  if (options.dryRun || report.problems.length) return report;

  const store = new PostgresStore({ pool: options.pool, validateState(next) {
    const result = inspectState(next);
    if (result.issues.length) throw Object.assign(new Error('Invalid state.'), { code: 'DATA_VALIDATION_FAILED' });
    return result;
  } });
  await store.initialize();
  // Same server, same users: sessions stay valid because the signing key moves too.
  await restoreCloudBackup(store, createCloudBackup(state, 0, archives), { confirmEmptyRestore: true, localFiles: true, keepSessions: true });
  if (secret) { await store.begin(); try { await store.setMetadata('jwt_secret', secret); await store.commit(); } catch (error) { await store.rollback(); throw error; } }
  report.migrated = true;
  // Read everything back and compare it with the source, collection by collection.
  await store.begin();
  try {
    const stored = await store.loadState();
    const differing = collectionNames.filter(name => canonical(stored[name]) !== canonical(state[name]));
    const storedArchives = Number((await store.transactionQuery('SELECT count(*) AS n FROM orbit_archives')).rows[0].n);
    if (differing.length) report.problems.push('After the move these collections differ from SQLite: ' + differing.join(', '));
    if (storedArchives !== archives.length) report.problems.push(`Archived records: ${storedArchives} stored, ${archives.length} expected.`);
    report.verified = !differing.length && storedArchives === archives.length;
  } finally { await store.rollback(); }
  return report;
}

export async function main(args = process.argv.slice(2)): Promise<void> {
  const allowed = ['--dry-run', '--confirm-empty-target'];
  if (args.some(arg => !allowed.includes(arg)) || args.length !== 1) throw new Error('Usage: npm run db:migrate-postgres -- --dry-run | --confirm-empty-target');
  const dryRun = args[0] === '--dry-run';
  const { config, acquireDataLock } = await import('../server/local-config.ts');
  if (config.serverless) throw new Error('Run the move on the server that holds the SQLite file, not on Vercel.');
  if (!/^postgres(?:ql)?:\/\//.test(config.databaseUrl)) throw new Error('Set DATABASE_URL to the PostgreSQL database (see .env.example).');
  // The SQLite server must be stopped, so nothing is written after the copy.
  acquireDataLock();
  const { Pool } = await import('pg');
  const pool = new Pool({ connectionString: config.databaseUrl, max: 2, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 10_000 });
  try {
    const report = await migrateSqliteToPostgres({ sqlitePath: config.sqlitePath, dataDir: config.dataDir, pool, dryRun });
    console.log(JSON.stringify(report, null, 2));
    if (report.problems.length) process.exitCode = 1;
    else if (report.migrated) console.log('Moved and verified. Set ORBIT_STORAGE=postgres and start the server. The SQLite file was not changed; keep it as a backup.');
    else console.log('Dry run passed: nothing was written. Run again with --confirm-empty-target to move the data.');
  } finally { await pool.end(); }
}
if (/^migrate-postgres\.(?:ts|cjs)$/.test(path.basename(process.argv[1] || ''))) {
  void main().catch(error => { console.error('Move to PostgreSQL failed:', error?.code || error?.message || 'storage error'); process.exitCode = 1; });
}
