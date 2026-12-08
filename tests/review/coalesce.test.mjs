import test from 'node:test';
import assert from 'node:assert/strict';
import { coalescedRefresh } from '../../src/lib/coalesce.ts';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

test('a burst of change events costs one refresh plus one trailing refresh', async () => {
  let runs = 0, release;
  const refresh = coalescedRefresh(async () => { runs++; await new Promise(resolve => { release = resolve; }); }, 5);
  for (let i = 0; i < 40; i++) refresh.request();
  await wait(20);
  assert.equal(runs, 1, 'events within the delay share the first refresh');
  for (let i = 0; i < 40; i++) refresh.request();
  release(); await wait(20);
  assert.equal(runs, 2, 'events during a refresh share exactly one trailing refresh');
  release(); await wait(20);
  assert.equal(runs, 2, 'nothing more runs without new events');
});

test('a failed refresh does not stop later ones, and cancel stops pending work', async () => {
  let runs = 0;
  const refresh = coalescedRefresh(async () => { runs++; throw new Error('offline'); }, 1);
  refresh.request(); await wait(10);
  refresh.request(); await wait(10);
  assert.equal(runs, 2);
  refresh.request(); refresh.cancel(); await wait(10);
  refresh.request(); await wait(10);
  assert.equal(runs, 2, 'a cancelled refresher stays quiet');
});
