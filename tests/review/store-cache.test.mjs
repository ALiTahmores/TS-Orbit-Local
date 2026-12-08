import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SqliteStore, emptyState } from '../../server/db/store.ts';

// saveState compares against what it last wrote instead of re-reading the
// database. A rolled-back save must not leave that memory believing its rows
// were stored, or the same change saved again would be skipped.
test('a save repeated after a rollback is still written', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-store-cache-'));
  const file = path.join(directory, 'orbit.sqlite');
  try {
    const store = new SqliteStore(file);
    const base = emptyState();
    base.users.push({ id: 'user_a', name: 'A', email: 'a@example.test' });
    store.saveState(base);

    const changed = structuredClone(base);
    changed.users[0].name = 'A2';
    changed.users.push({ id: 'user_b', name: 'B', email: 'b@example.test' });
    store.begin(); store.saveState(changed); store.rollback();
    assert.deepEqual(store.loadState().users.map(user => user.name), ['A'], 'the rollback restored the stored rows');

    store.saveState(changed);
    store.close();
    const reopened = new SqliteStore(file);
    try {
      assert.deepEqual(reopened.loadState().users.map(user => user.name), ['A2', 'B']);
      assert.equal(reopened.getStatus().collections.users, 2);
    } finally { reopened.close(); }
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('removing rows after cached saves keeps registries consistent', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-store-cache-'));
  const file = path.join(directory, 'orbit.sqlite');
  try {
    const store = new SqliteStore(file);
    const state = emptyState();
    for (const id of ['user_a', 'user_b', 'user_c']) state.users.push({ id, name: id, email: id + '@example.test' });
    store.saveState(state);
    state.users.splice(0, 1);
    store.saveState(state);
    state.users.push({ id: 'user_a', name: 'again', email: 'again@example.test' });
    store.saveState(state);
    const ids = store.database.prepare("SELECT entity_id, ordinal FROM entity_registry WHERE collection='users' ORDER BY ordinal").all().map(row => [row.entity_id, Number(row.ordinal)]);
    assert.deepEqual(ids, [['user_b', 0], ['user_c', 1], ['user_a', 2]]);
    assert.deepEqual(store.getStatus().integrity, 'ok');
    store.close();
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

// Logs are stored newest-last so a new entry at the front of the array leaves
// every stored row in place, while the loaded order stays newest-first.
test('prepending a log entry keeps stored rows in place and the loaded order', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-store-cache-'));
  const file = path.join(directory, 'orbit.sqlite');
  const ordinals = store => Object.fromEntries(store.database.prepare('SELECT entity_id, ordinal FROM "auditLogs"').all().map(row => [row.entity_id, Number(row.ordinal)]));
  try {
    const store = new SqliteStore(file);
    const state = emptyState();
    for (const id of ['log_a', 'log_b', 'log_c']) state.auditLogs.unshift({ id, action: id });
    store.saveState(state);
    const before = ordinals(store);
    state.auditLogs.unshift({ id: 'log_d', action: 'log_d' });
    store.saveState(state);
    const after = ordinals(store);
    for (const id of ['log_a', 'log_b', 'log_c']) assert.equal(after[id], before[id], id + ' stays where it was stored');
    assert.deepEqual(store.loadState().auditLogs.map(row => row.id), ['log_d', 'log_c', 'log_b', 'log_a']);
    store.close();
    const reopened = new SqliteStore(file);
    try { assert.deepEqual(reopened.loadState().auditLogs.map(row => row.id), ['log_d', 'log_c', 'log_b', 'log_a']); }
    finally { reopened.close(); }
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('a database stored before reversed log ordinals keeps its order through the upgrade', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-store-cache-'));
  const file = path.join(directory, 'orbit.sqlite');
  try {
    const store = new SqliteStore(file);
    const state = emptyState();
    for (const id of ['log_a', 'log_b', 'log_c']) state.auditLogs.unshift({ id, action: id });
    store.saveState(state);
    // Rewrite to the earlier layout: ordinal equals array index, no upgrade marker.
    store.database.exec(`DELETE FROM metadata WHERE key='newest_first_ordinals_v1';
      UPDATE "auditLogs" SET ordinal = -ordinal - 1; UPDATE "auditLogs" SET ordinal = 2 - (-ordinal - 1);
      UPDATE entity_registry SET ordinal = -ordinal - 1 WHERE collection='auditLogs'; UPDATE entity_registry SET ordinal = 2 - (-ordinal - 1) WHERE collection='auditLogs';`);
    store.close();
    const old = new SqliteStore(file);
    const loaded = old.loadState();
    assert.deepEqual(loaded.auditLogs.map(row => row.id), ['log_c', 'log_b', 'log_a'], 'the earlier layout loads in array order');
    loaded.auditLogs.unshift({ id: 'log_d', action: 'log_d' });
    old.saveState(loaded);
    old.close();
    const upgraded = new SqliteStore(file);
    try {
      assert.deepEqual(upgraded.loadState().auditLogs.map(row => row.id), ['log_d', 'log_c', 'log_b', 'log_a']);
      assert.ok(upgraded.database.prepare("SELECT value FROM metadata WHERE key='newest_first_ordinals_v1'").get());
      assert.equal(upgraded.getStatus().integrity, 'ok');
    } finally { upgraded.close(); }
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
