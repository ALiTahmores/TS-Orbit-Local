import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { placeTourCard, shouldAutoStartTour, tourMemoryKey, tourStepsFor, TOUR_STEPS } from '../../src/lib/productTour.ts';

const now = Date.UTC(2026, 11, 8);

test('the tour starts by itself once: never after finishing or declining, and not while put off', () => {
  assert.equal(shouldAutoStartTour({}, now), true, 'a first visit starts the tour');
  assert.equal(shouldAutoStartTour({ status: 'done' }, now), false);
  assert.equal(shouldAutoStartTour({ status: 'dismissed' }, now), false);
  assert.equal(shouldAutoStartTour({ snoozeUntil: now + 1000 }, now), false, '"later" holds the tour back');
  assert.equal(shouldAutoStartTour({ snoozeUntil: now - 1000 }, now), true, 'and lets it return once the delay is over');
});

test('people who cannot create projects skip the practice-project step but keep the task step', () => {
  const manager = tourStepsFor(true).map(step => step.id);
  const member = tourStepsFor(false).map(step => step.id);
  assert.ok(manager.includes('new-project') && manager.includes('new-task'));
  assert.ok(!member.includes('new-project') && member.includes('new-task'));
  assert.equal(manager.indexOf('new-project') + 1, manager.indexOf('new-task'), 'the task is created right after the project');
  assert.deepEqual([manager[0], manager.at(-1)], ['welcome', 'finish']);
});

test('every highlighted element of the tour exists in the interface', () => {
  const sources = ['src/components/Layout.tsx', 'src/components/DashboardView.tsx', 'src/components/widgets/EmptyDashboard.tsx',
    'src/components/TasksGlobalView.tsx', 'src/components/reports/roadmap/ProjectRoadmapPlan.tsx'].map(file => fs.readFileSync(file, 'utf8')).join('\n');
  for (const step of TOUR_STEPS) {
    for (const selector of step.targets || []) {
      const anchor = selector.match(/data-tour="([^"]+)"/)?.[1];
      const id = selector.match(/^#(.+)$/)?.[1];
      if (anchor) assert.ok(sources.includes(`data-tour="${anchor}"`) || sources.includes(`'${anchor}'`), `missing data-tour="${anchor}" for step ${step.id}`);
      if (id) assert.ok(sources.includes(`id="${id}"`), `missing #${id} for step ${step.id}`);
    }
    if (step.waitFor) assert.ok(step.actionLabel && step.waitingText, `${step.id} tells the user what to do while it waits`);
  }
});

test('the step card sits under its element, flips above near the bottom, and stays on screen', () => {
  const viewport = { width: 1280, height: 800 };
  const card = { width: 360, height: 200 };
  assert.deepEqual(placeTourCard({ top: 100, left: 600, width: 200, height: 40 }, card, viewport), { top: 154, left: 520 });
  assert.equal(placeTourCard({ top: 700, left: 600, width: 200, height: 40 }, card, viewport).top, 700 - 14 - 200);
  const edge = placeTourCard({ top: 100, left: 1250, width: 30, height: 30 }, card, viewport);
  assert.equal(edge.left, 1280 - 360 - 12, 'clamped to the right edge');
  const tall = placeTourCard({ top: 20, left: 900, width: 300, height: 760 }, card, viewport);
  assert.equal(tall.left, 900 - 14 - 360, 'a full-height element such as the sidebar gets the card beside it');
  assert.deepEqual(placeTourCard(null, card, viewport), { top: 300, left: 460 }, 'steps without an element are centred');
});

test('what the browser remembers about the tour survives reloads and workspace switches', () => {
  // Keys with these prefixes are workspace caches, cleared on every load (src/lib/api.ts).
  assert.doesNotMatch(tourMemoryKey('usr_1'), /^(orbit_|TS_ORBIT_|agency_|orgSettings_)/);
  const api = fs.readFileSync('src/lib/api.ts', 'utf8');
  assert.match(api, /const businessKey = \(key: string\) => \/\^\(orbit_\|TS_ORBIT_\|agency_\|orgSettings_\)\//, 'update this test if the cache prefixes change');
});
