// Turns the project's team checklists into a progress map: one row per team,
// one node per roadmap phase, read right to left like the rest of the interface.
import type { ChecklistPhase, MapPosition, TeamChecklist } from './teamRoadmaps';

// Same rule as phaseProgress in teamRoadmaps; repeated so this module has no runtime imports.
const phaseProgress = (phase: { steps: { completed?: boolean }[] }) => {
  const done = phase.steps.filter(step => step.completed).length;
  return { done, total: phase.steps.length, complete: phase.steps.length > 0 && done === phase.steps.length, started: done > 0 };
};

export type PhaseState = 'done' | 'active' | 'todo';

export interface PhaseNodeData extends Record<string, unknown> {
  laneId: string;
  laneName: string;
  color: string;
  phaseId: string;
  title: string;
  description: string;
  order: number;
  done: number;
  total: number;
  state: PhaseState;
  /** The first unfinished phase of its team: where the team works now. */
  current: boolean;
  /** The team's row on the map. */
  row: number;
  /** Where the team's row starts on the map; a card's stored position is relative to it. */
  rowY: number;
  /** The card was placed by hand rather than by the automatic layout. */
  placed: boolean;
}

export interface RoadmapFlowGraph {
  nodes: { id: string; position: { x: number; y: number }; data: PhaseNodeData }[];
  edges: { id: string; source: string; target: string; data: { state: PhaseState; current: boolean; color: string } }[];
  totals: { phases: number; done: number; active: number; todo: number; steps: number; stepsDone: number; percent: number };
  lanes: { id: string; name: string; color: string; done: number; total: number; percent: number; currentPhase: string | null }[];
}

export const FLOW_LAYOUT = { columnGap: 280, rowGap: 200 } as const;
const FALLBACK_COLOR = '#2563EB';

/** Where the automatic layout puts a team's phase: the first at the right edge, later ones to the left. */
export const autoPosition = (index: number): MapPosition => ({ x: -index * FLOW_LAYOUT.columnGap, y: 0 });
const validPosition = (position: MapPosition | null | undefined): MapPosition | null =>
  position && Number.isFinite(position.x) && Number.isFinite(position.y) ? { x: position.x, y: position.y } : null;

/** A phase is done when every step is ticked, active once any step is. */
export function phaseState(phase: { steps: { completed?: boolean }[] }): PhaseState {
  const progress = phaseProgress(phase);
  return progress.complete ? 'done' : progress.started ? 'active' : 'todo';
}

/**
 * Lays the checklists out as rows. The first phase of each team sits at the
 * right edge (x = 0) and later phases move left, so the map reads in the same
 * direction as the Persian interface around it.
 */
export function buildRoadmapFlow(checklists: TeamChecklist[]): RoadmapFlowGraph {
  const graph: RoadmapFlowGraph = { nodes: [], edges: [], totals: { phases: 0, done: 0, active: 0, todo: 0, steps: 0, stepsDone: 0, percent: 0 }, lanes: [] };
  // Each row starts below the lowest card of the row above, so a card dragged
  // down in one team never lands on the next team's cards.
  let rowY = 0, previousBottom = 0;
  checklists.forEach((list, row) => {
    const color = list.color || FALLBACK_COLOR;
    const phases = list.phases.filter(phase => Array.isArray(phase.steps));
    const offsets = phases.map(phase => validPosition(phase.position)?.y ?? 0);
    rowY = row === 0 ? 0 : previousBottom + FLOW_LAYOUT.rowGap - Math.min(0, ...offsets);
    previousBottom = rowY + Math.max(0, ...offsets);
    const frontier = phases.findIndex(phase => phaseState(phase) !== 'done');
    let laneDone = 0, laneTotal = 0;
    phases.forEach((phase, index) => {
      const { done, total } = phaseProgress(phase);
      const state = phaseState(phase);
      const id = `${list.id}:${phase.id}`;
      laneDone += done; laneTotal += total;
      const place = validPosition(phase.position) || autoPosition(index);
      graph.totals[state]++;
      graph.nodes.push({
        id, position: { x: place.x, y: rowY + place.y },
        data: { laneId: list.id, laneName: list.teamName, color, phaseId: phase.id, title: phase.title, description: phase.description || '', order: index + 1, done, total, state, current: index === frontier, row, rowY, placed: !!validPosition(phase.position) },
      });
      if (index > 0) graph.edges.push({ id: `${id}:in`, source: `${list.id}:${phases[index - 1].id}`, target: id, data: { state, current: index === frontier, color } });
    });
    graph.totals.phases += phases.length; graph.totals.steps += laneTotal; graph.totals.stepsDone += laneDone;
    graph.lanes.push({ id: list.id, name: list.teamName, color, done: laneDone, total: laneTotal, percent: laneTotal ? Math.round((laneDone / laneTotal) * 100) : 0, currentPhase: frontier >= 0 ? phases[frontier].title : null });
  });
  graph.totals.percent = graph.totals.steps ? Math.round((graph.totals.stepsDone / graph.totals.steps) * 100) : 0;
  return graph;
}

// ---------------------------------------------------------------------------
// Editing a team's roadmap on the map. Each helper returns a new phase list and
// leaves the input untouched, so the editor can keep earlier versions for undo.

/** A short identifier for a new phase or step (letters, digits and dashes, as the server expects). */
export const mapId = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;

/** The map node identifier of a team checklist's phase. */
export const nodeIdOf = (listId: string, phaseId: string) => `${listId}:${phaseId}`;
export function splitNodeId(nodeId: string): { listId: string; phaseId: string } {
  const at = nodeId.indexOf(':');
  return at < 0 ? { listId: nodeId, phaseId: '' } : { listId: nodeId.slice(0, at), phaseId: nodeId.slice(at + 1) };
}

export function newPhase(title: string): ChecklistPhase {
  return { id: mapId('phase'), title, description: '', steps: [] };
}

/**
 * Puts a phase after another one (or at the end). When the team's cards were
 * placed by hand, the new card goes one column beyond the phase it follows.
 */
export function insertPhase(phases: ChecklistPhase[], afterId: string | null, phase: ChecklistPhase): ChecklistPhase[] {
  const at = afterId ? phases.findIndex(row => row.id === afterId) : phases.length - 1;
  const index = at < 0 ? phases.length - 1 : at;
  let added = phase;
  if (phases.some(row => validPosition(row.position)) && index >= 0) {
    const from = validPosition(phases[index].position) || autoPosition(index);
    added = { ...phase, position: { x: from.x - FLOW_LAYOUT.columnGap, y: from.y } };
  }
  return [...phases.slice(0, index + 1), added, ...phases.slice(index + 1)];
}

/**
 * Connecting two cards sets the order of work: the target phase moves to come
 * right after the source phase. Linking a phase to itself changes nothing.
 */
export function connectPhases(phases: ChecklistPhase[], sourceId: string, targetId: string): ChecklistPhase[] {
  if (sourceId === targetId) return phases;
  const target = phases.find(row => row.id === targetId);
  if (!target || !phases.some(row => row.id === sourceId)) return phases;
  const rest = phases.filter(row => row.id !== targetId);
  const at = rest.findIndex(row => row.id === sourceId);
  const next = [...rest.slice(0, at + 1), target, ...rest.slice(at + 1)];
  return next.every((row, index) => row === phases[index]) ? phases : next;
}

export function removePhase(phases: ChecklistPhase[], phaseId: string): ChecklistPhase[] {
  return phases.filter(row => row.id !== phaseId);
}

/** Moves a phase one place earlier (-1) or later (1) in the order of work. */
export function shiftPhase(phases: ChecklistPhase[], phaseId: string, by: -1 | 1): ChecklistPhase[] {
  const index = phases.findIndex(row => row.id === phaseId), to = index + by;
  if (index < 0 || to < 0 || to >= phases.length) return phases;
  const next = [...phases];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

/** Records where a card was dropped, relative to its team's row. */
export function placePhase(phases: ChecklistPhase[], phaseId: string, position: MapPosition): ChecklistPhase[] {
  const point = { x: Math.round(position.x), y: Math.round(position.y) };
  return phases.map(row => row.id === phaseId ? { ...row, position: point } : row);
}

/** Forgets hand-placed positions so the automatic layout applies again. */
export function resetLayout(phases: ChecklistPhase[]): ChecklistPhase[] {
  return phases.map(row => ({ ...row, position: null }));
}

/** A portable copy of the project's roadmaps, for the "export JSON" button. */
export function roadmapExport(projectTitle: string, lists: TeamChecklist[]) {
  return {
    project: projectTitle,
    exportedAt: new Date().toISOString(),
    roadmaps: lists.map(list => ({
      team: list.teamName,
      color: list.color || '',
      phases: list.phases.map(phase => ({
        title: phase.title, description: phase.description || '', position: validPosition(phase.position),
        steps: phase.steps.map(step => ({ title: step.title, required: step.required !== false, completed: !!step.completed })),
      })),
    })),
  };
}
