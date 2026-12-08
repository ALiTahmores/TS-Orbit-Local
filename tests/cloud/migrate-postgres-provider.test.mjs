import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { SqliteStore, emptyState } from '../../server/db/store.ts';
import { migrateSqliteToPostgres } from '../../scripts/migrate-postgres.ts';

// Explicit opt-in only, like the other provider checks: everything is written to a
// random, empty schema that is dropped afterwards. CLOUD_TEST_SHARED_SCHEMA=1 uses the
// public schema instead, for a throwaway engine without per-connection search_path
// (for example PGlite); never set it for a database that holds anything.
const connectionString = process.env.CLOUD_TEST_DATABASE_URL;
const shared = process.env.CLOUD_TEST_SHARED_SCHEMA === '1';

function sourceDatabase(dataDir) {
  const at = '2026-01-01T00:00:00.000Z', storageKey = randomUUID();
  const state = emptyState();
  state.users.push({ id: 'user-a', name: 'Synthetic A', email: 'a@orbit.test', status: 'ACTIVE', createdAt: at });
  state.workspaces.push({ id: 'workspace-a', name: 'Synthetic workspace', ownerId: 'user-a', members: [{ userId: 'user-a', role: 'OWNER' }] });
  state.projects.push({ id: 'project-a', workspaceId: 'workspace-a', title: 'Synthetic project' });
  state.tasks.push({ id: 'task-a', workspaceId: 'workspace-a', projectId: 'project-a', title: 'Synthetic task', status: 'todo' });
  state.userSessions.push({ id: 'session-a', userId: 'user-a', status: 'active', expiresAt: '2099-01-01T00:00:00.000Z' });
  state.files.push({ id: 'file-a', workspaceId: 'workspace-a', projectId: 'project-a', name: 'a.txt', managed: true, storageKey });
  state.auditLogs.push({ id: 'log-2', action: 'second', timestamp: at }, { id: 'log-1', action: 'first', timestamp: at });
  const store = new SqliteStore(path.join(dataDir, 'orbit.sqlite'));
  try {
    store.saveState(state);
    store.database.prepare("INSERT INTO metadata(key,value) VALUES ('jwt_secret',?)").run('ab'.repeat(48));
  } finally { store.close(); }
  fs.mkdirSync(path.join(dataDir, 'files', 'blobs'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'files', 'blobs', storageKey), 'synthetic bytes');
  return state;
}

test('SQLite data moves into an empty PostgreSQL database and reads back identically', { skip: !connectionString, timeout: 120_000 }, async () => {
  const namespace = shared ? 'public' : 'orbit_migrate_test_' + randomUUID().replaceAll('-', '');
  const admin = new Pool({ connectionString, max: 1 }); const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-migrate-test-'));
  let created = false, pool;
  try {
    if (!shared) { await admin.query(`CREATE SCHEMA "${namespace}"`); created = true; }
    const url = new URL(connectionString); if (!shared) url.searchParams.set('options', '-c search_path=' + namespace);
    pool = new Pool({ connectionString: url.href, max: 2 });
    const source = sourceDatabase(dataDir), sqlitePath = path.join(dataDir, 'orbit.sqlite');

    const dry = await migrateSqliteToPostgres({ sqlitePath, dataDir, pool, dryRun: true });
    assert.deepEqual(dry.problems, []); assert.equal(dry.migrated, false); assert.equal(dry.source.collections.tasks, 1);
    assert.equal(dry.files.managed, 1); assert.deepEqual(dry.files.missing, []); assert.equal(dry.target.empty, true);
    assert.equal((await pool.query("SELECT to_regclass('orbit_records') AS t")).rows[0].t, null, 'a dry run writes nothing');

    const moved = await migrateSqliteToPostgres({ sqlitePath, dataDir, pool, dryRun: false });
    assert.deepEqual(moved.problems, []); assert.equal(moved.migrated, true); assert.equal(moved.verified, true);
    const titles = (await pool.query("SELECT payload->>'title' AS title FROM orbit_records WHERE collection='tasks'")).rows.map(row => row.title);
    assert.deepEqual(titles, [source.tasks[0].title]);
    const session = (await pool.query("SELECT payload->>'status' AS status FROM orbit_records WHERE collection='userSessions'")).rows[0];
    assert.equal(session.status, 'active', 'sessions stay valid because the signing key moves too');
    assert.equal((await pool.query("SELECT payload FROM orbit_metadata WHERE key='jwt_secret'")).rows[0].payload, 'ab'.repeat(48));
    // Logs are stored under reversed ordinals: the newest entry has the highest one.
    const logs = (await pool.query("SELECT payload->>'id' AS id FROM orbit_records WHERE collection='auditLogs' ORDER BY ordinal DESC")).rows.map(row => row.id);
    assert.deepEqual(logs, ['log-2', 'log-1'], 'newest-first log order is kept');

    const again = await migrateSqliteToPostgres({ sqlitePath, dataDir, pool, dryRun: false });
    assert.equal(again.migrated, false); assert.match(again.problems.join(' '), /already holds data/);
    assert.ok(fs.existsSync(sqlitePath), 'the SQLite file is kept as the rollback copy');
  } finally {
    await pool?.end();
    if (created) await admin.query(`DROP SCHEMA "${namespace}" CASCADE`);
    await admin.end(); fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('a dry run reports missing file bytes without writing', { skip: !connectionString, timeout: 60_000 }, async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-migrate-test-')), pool = new Pool({ connectionString, max: 1 });
  try {
    const source = sourceDatabase(dataDir);
    fs.rmSync(path.join(dataDir, 'files', 'blobs', source.files[0].storageKey));
    const report = await migrateSqliteToPostgres({ sqlitePath: path.join(dataDir, 'orbit.sqlite'), dataDir, pool, dryRun: true });
    assert.deepEqual(report.files.missing, ['file-a']); assert.match(report.problems.join(' '), /missing/); assert.equal(report.migrated, false);
  } finally { await pool.end(); fs.rmSync(dataDir, { recursive: true, force: true }); }
});
