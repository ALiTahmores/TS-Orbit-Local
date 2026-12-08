import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRoadmapFlow, connectPhases, FLOW_LAYOUT, insertPhase, newPhase, phaseState, placePhase, removePhase, resetLayout, roadmapExport, shiftPhase, splitNodeId } from '../../src/lib/roadmapFlow.ts';

const step = (id, completed) => ({ id, title: id, completed });
const list = (id, teamName, phases) => ({ id, teamId: 'team-' + id, teamName, color: '#DB2777', phases });

test('a phase is done when every step is ticked, active once any is, otherwise not started', () => {
  assert.equal(phaseState({ steps: [step('a', true), step('b', true)] }), 'done');
  assert.equal(phaseState({ steps: [step('a', true), step('b', false)] }), 'active');
  assert.equal(phaseState({ steps: [step('a', false)] }), 'todo');
  assert.equal(phaseState({ steps: [] }), 'todo', 'an empty phase is never reported as done');
});

test('each team is a row read right to left, and the first unfinished phase is marked current', () => {
  const graph = buildRoadmapFlow([
    list('uiux', 'UI/UX', [
      { id: 'p1', title: 'Research', steps: [step('s1', true), step('s2', true)] },
      { id: 'p2', title: 'Wireframes', steps: [step('s3', true), step('s4', false)] },
      { id: 'p3', title: 'Hand-off', steps: [step('s5', false)] },
    ]),
    list('seo', 'SEO', [{ id: 'q1', title: 'Audit', steps: [step('t1', false), step('t2', false)] }]),
  ]);
  assert.deepEqual(graph.nodes.map(node => [node.id, node.position.x, node.position.y, node.data.state, node.data.current]), [
    ['uiux:p1', -0, 0, 'done', false],
    ['uiux:p2', -FLOW_LAYOUT.columnGap, 0, 'active', true],
    ['uiux:p3', -2 * FLOW_LAYOUT.columnGap, 0, 'todo', false],
    ['seo:q1', -0, FLOW_LAYOUT.rowGap, 'todo', true],
  ]);
  assert.deepEqual(graph.edges.map(edge => [edge.source, edge.target, edge.data.state, edge.data.current]), [
    ['uiux:p1', 'uiux:p2', 'active', true],
    ['uiux:p2', 'uiux:p3', 'todo', false],
  ], 'phases link only within their own team');
  assert.deepEqual(graph.totals, { phases: 4, done: 1, active: 1, todo: 2, steps: 7, stepsDone: 3, percent: 43 });
  assert.deepEqual(graph.lanes.map(lane => [lane.name, lane.percent, lane.currentPhase]), [['UI/UX', 60, 'Wireframes'], ['SEO', 0, 'Audit']]);
});

test('a finished roadmap has no current phase and an empty project has an empty map', () => {
  const graph = buildRoadmapFlow([list('brand', 'Brand', [{ id: 'b1', title: 'Logo', steps: [step('x', true)] }])]);
  assert.equal(graph.lanes[0].currentPhase, null);
  assert.equal(graph.nodes[0].data.current, false);
  assert.deepEqual(buildRoadmapFlow([]).totals, { phases: 0, done: 0, active: 0, todo: 0, steps: 0, stepsDone: 0, percent: 0 });
});

const ids = phases => phases.map(phase => phase.id);
const four = () => ['a', 'b', 'c', 'd'].map(id => ({ id, title: id.toUpperCase(), steps: [step(id + '1', false)] }));

test('hand-placed cards keep their place, relative to their team row', () => {
  const graph = buildRoadmapFlow([
    list('one', 'One', [{ id: 'p1', title: 'P1', steps: [], position: { x: 40, y: -30 } }, { id: 'p2', title: 'P2', steps: [] }]),
    list('two', 'Two', [{ id: 'q1', title: 'Q1', steps: [], position: { x: 10, y: 15 } }]),
  ]);
  assert.deepEqual(graph.nodes[0].position, { x: 40, y: -30 });
  assert.equal(graph.nodes[0].data.placed, true);
  assert.deepEqual(graph.nodes[1].position, { x: -FLOW_LAYOUT.columnGap, y: 0 }, 'an unplaced card follows the automatic layout');
  assert.deepEqual(graph.nodes[2].position, { x: 10, y: FLOW_LAYOUT.rowGap + 15 });
  assert.equal(graph.nodes[2].data.row, 1);
  assert.deepEqual(splitNodeId(graph.nodes[2].id), { listId: 'two', phaseId: 'q1' });
});

test('a team row starts below cards dragged down in the row above', () => {
  const graph = buildRoadmapFlow([
    list('one', 'One', [{ id: 'p1', title: 'P1', steps: [], position: { x: 0, y: 158 } }]),
    list('two', 'Two', [{ id: 'q1', title: 'Q1', steps: [] }, { id: 'q2', title: 'Q2', steps: [], position: { x: -280, y: -50 } }]),
    list('three', 'Three', [{ id: 'r1', title: 'R1', steps: [] }]),
  ]);
  const at = id => graph.nodes.find(node => node.data.phaseId === id);
  assert.equal(at('p1').data.rowY, 0);
  assert.equal(at('q1').position.y, 158 + FLOW_LAYOUT.rowGap + 50, 'below the dragged card, with room for its own raised card');
  assert.equal(at('q2').position.y - at('q2').data.rowY, -50, 'stored positions stay relative to their row');
  assert.equal(at('q2').position.y, 158 + FLOW_LAYOUT.rowGap);
  assert.equal(at('r1').position.y, at('q1').position.y + FLOW_LAYOUT.rowGap);
});

test('linking two cards sets the order of work: the target comes right after the source', () => {
  const phases = four();
  assert.deepEqual(ids(connectPhases(phases, 'a', 'd')), ['a', 'd', 'b', 'c']);
  assert.deepEqual(ids(connectPhases(phases, 'd', 'a')), ['b', 'c', 'd', 'a']);
  assert.equal(connectPhases(phases, 'a', 'b'), phases, 'phases already in order are left as they are');
  assert.equal(connectPhases(phases, 'a', 'a'), phases);
  assert.equal(connectPhases(phases, 'a', 'missing'), phases);
  assert.deepEqual(ids(phases), ['a', 'b', 'c', 'd'], 'the input is never changed');
});

test('phases are added, moved, removed and placed without touching the input', () => {
  const phases = four();
  const added = newPhase('New');
  assert.match(added.id, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(ids(insertPhase(phases, 'b', added)), ['a', 'b', added.id, 'c', 'd']);
  assert.deepEqual(ids(insertPhase(phases, null, added)), ['a', 'b', 'c', 'd', added.id]);
  assert.equal(insertPhase(phases, 'b', added)[2].position, undefined, 'automatic layout stays automatic');
  const placed = placePhase(phases, 'b', { x: 12.4, y: -7.6 });
  assert.deepEqual(placed[1].position, { x: 12, y: -8 });
  assert.deepEqual(insertPhase(placed, 'b', added)[2].position, { x: 12 - FLOW_LAYOUT.columnGap, y: -8 }, 'a new card goes one column past a hand-placed one');
  assert.deepEqual(ids(shiftPhase(phases, 'c', -1)), ['a', 'c', 'b', 'd']);
  assert.equal(shiftPhase(phases, 'a', -1), phases);
  assert.deepEqual(ids(removePhase(phases, 'b')), ['a', 'c', 'd']);
  assert.ok(resetLayout(placed).every(phase => phase.position === null));
  assert.equal(phases[1].position, undefined);
});

test('the export carries each team, its phases, steps and ticks', () => {
  const data = roadmapExport('Site', [list('one', 'One', [{ id: 'p1', title: 'P1', description: 'd', steps: [step('s1', true)], position: { x: 1, y: 2 } }])]);
  assert.equal(data.project, 'Site');
  assert.deepEqual(data.roadmaps[0].phases[0], { title: 'P1', description: 'd', position: { x: 1, y: 2 }, steps: [{ title: 's1', required: true, completed: true }] });
});
