// Project progress map, adapted from the "interactive workflow blueprint" design:
// the same cards, gradient links and moving pulse. Each card is a roadmap phase;
// the pulse runs into the phase a team is working on now. For managers the map is
// an editor: cards are dragged to a new place, selected for editing, and linked
// handle to handle to change the order of work.
import React, { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  ReactFlow, Handle, Position, applyNodeChanges, getBezierPath, useNodesInitialized, useReactFlow,
  type Connection, type Edge, type EdgeProps, type Node, type NodeChange, type NodeProps, type ReactFlowInstance,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import './roadmap-flow.css';
import { num } from './dashboard-kit';
import type { PhaseNodeData, PhaseState, RoadmapFlowGraph } from '../../lib/roadmapFlow';

type PhaseNode = Node<PhaseNodeData, 'phase'>;
type PhaseEdge = Edge<{ state: PhaseState; current: boolean; color: string }, 'progress'>;

const stateLabel: Record<PhaseState, string> = { done: 'انجام شد', active: 'در حال انجام', todo: 'شروع نشده' };
const glyph: Record<PhaseState, string> = {
  done: 'M5 12.5l4.2 4.2L19 7',
  active: 'M8 5.5v13l10-6.5z',
  todo: 'M12 6v6l4 2 M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
};

function PhaseCard({ data, selected, isConnectable }: NodeProps<PhaseNode>) {
  const percent = data.total ? Math.round((data.done / data.total) * 100) : 0;
  return (
    <div className="rf-node" data-state={data.state} data-current={data.current} data-selected={selected} data-editable={isConnectable} dir="rtl" style={{ '--rf-accent': data.color } as CSSProperties}>
      <Handle type="target" position={Position.Right} isConnectable={isConnectable} />
      <div className="rf-node-head">
        <span className="rf-glyph" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={glyph[data.state]} /></svg></span>
        <div className="rf-node-title">
          <strong>{data.title}</strong>
          <small>{`فاز ${num(data.order)} — ${data.laneName}`}</small>
        </div>
      </div>
      <div className="rf-node-body">
        <div className="rf-meter" aria-hidden="true"><i style={{ width: `${percent}%` }} /></div>
        <div className="rf-node-foot">
          <span className="rf-chip">{data.current && data.state === 'todo' ? 'نوبت بعدی' : stateLabel[data.state]}</span>
          <span className="rf-count">{data.total ? `${num(data.done)} از ${num(data.total)} قدم` : 'بدون قدم'}</span>
        </div>
      </div>
      <Handle type="source" position={Position.Left} isConnectable={isConnectable} />
    </div>
  );
}

function ProgressLink(props: EdgeProps<PhaseEdge>) {
  const gradient = `rf-${useId().replace(/:/g, '')}`;
  const [path] = getBezierPath(props);
  const state = props.data?.state ?? 'todo';
  const color = props.data?.color ?? 'var(--rf-primary)';
  return (
    <g className="rf-link" data-state={state} data-current={props.data?.current}>
      <defs><linearGradient id={gradient}><stop stopColor={color} /><stop offset="1" stopColor="var(--rf-done)" /></linearGradient></defs>
      <path d={path} className="rf-edge-halo" />
      <path d={path} className="rf-edge" style={state === 'todo' ? undefined : { stroke: `url(#${gradient})` }} />
      {props.data?.current && <path d={path} className="rf-edge-pulse" />}
    </g>
  );
}

const nodeTypes = { phase: PhaseCard };
const edgeTypes = { progress: ProgressLink };

const READABLE_ZOOM = 0.6, EDGE = 24;

/**
 * Places the map after the cards are measured and whenever the canvas or the
 * team filter changes. The whole map is shown when it stays readable; a longer
 * roadmap opens on its first phases at the right edge and is dragged to see the rest.
 */
function PlaceMap({ width, height, focus }: { width: number; height: number; focus: string }) {
  const ready = useNodesInitialized();
  const flow = useReactFlow<PhaseNode, PhaseEdge>();
  const last = useRef('');
  useEffect(() => {
    const key = `${width}:${height}:${focus}`;
    if (!ready || !width || last.current === key) return;
    let second = 0;
    const first = requestAnimationFrame(() => { second = requestAnimationFrame(() => {
      last.current = key;
      const nodes = flow.getNodes();
      if (!nodes.length) return;
      const cardWidth = nodes[0].measured?.width ?? 232, cardHeight = nodes[0].measured?.height ?? 130;
      const left = Math.min(...nodes.map(node => node.position.x)), right = Math.max(...nodes.map(node => node.position.x)) + cardWidth;
      const top = Math.min(0, ...nodes.map(node => node.position.y)), bottom = Math.max(...nodes.map(node => node.position.y)) + cardHeight;
      const fit = Math.min(1, (width - 2 * EDGE) / (right - left), (height - 2 * EDGE) / (bottom - top));
      if (fit >= READABLE_ZOOM) { void flow.fitView({ padding: 0.12, maxZoom: 1 }); return; }
      const zoom = Math.max(0.3, Math.min(READABLE_ZOOM, (height - 2 * EDGE) / (bottom - top)));
      const y = Math.max(EDGE, (height - (bottom - top) * zoom) / 2) - top * zoom;
      void flow.setViewport({ x: width - EDGE - right * zoom, y, zoom });
    }); });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
  }, [ready, width, height, focus, flow]);
  return null;
}

export interface RoadmapFlowProps {
  graph: RoadmapFlowGraph;
  /** Called with the team checklist and phase when a card is opened (read-only map). */
  onOpenPhase?: (laneId: string, phaseId: string) => void;
  /** Managers edit the map: cards can be dragged, selected and linked. */
  editable?: boolean;
  selectedId?: string | null;
  onSelect?: (nodeId: string | null) => void;
  /** A card was dropped; the position is the map's own (absolute) one. */
  onMoveNode?: (nodeId: string, position: { x: number; y: number }) => void;
  /** A link was drawn from one card's handle to another's. */
  onConnectNodes?: (sourceId: string, targetId: string) => void;
  /** Extra buttons shown with the zoom controls. */
  tools?: ReactNode;
  className?: string;
}

export default function RoadmapFlow({ graph, onOpenPhase, editable = false, selectedId = null, onSelect, onMoveNode, onConnectNodes, tools, className = '' }: RoadmapFlowProps) {
  const canvas = useRef<HTMLDivElement>(null);
  const [flow, setFlow] = useState<ReactFlowInstance<PhaseNode, PhaseEdge> | null>(null);
  const [width, setWidth] = useState(0);
  const [paused, setPaused] = useState(false);
  const laidOut = useMemo<PhaseNode[]>(() => graph.nodes.map(node => ({
    ...node, type: 'phase', draggable: editable, connectable: editable, selected: node.id === selectedId,
    ariaLabel: `${node.data.title}، ${node.data.laneName}: ${stateLabel[node.data.state]}، ${num(node.data.done)} از ${num(node.data.total)} قدم`,
  })), [graph, editable, selectedId]);
  // React Flow stores each card's measured size and drag position through node
  // changes; without them it cannot fit or move the map, so the nodes are kept in
  // state and the changes applied. A new graph (after a save) replaces them.
  const [nodes, setNodes] = useState<PhaseNode[]>(laidOut);
  useEffect(() => setNodes(previous => laidOut.map(node => {
    const old = previous.find(row => row.id === node.id);
    return old?.measured ? { ...node, measured: old.measured } : node;
  })), [laidOut]);
  const onNodesChange = useCallback((changes: NodeChange<PhaseNode>[]) => setNodes(current => applyNodeChanges(changes.filter(change => change.type !== 'select' && change.type !== 'remove'), current)), []);
  const edges = useMemo<PhaseEdge[]>(() => graph.edges.map(edge => ({ ...edge, type: 'progress', focusable: false, selectable: false })), [graph]);
  const lane = useMemo(() => new Map(graph.nodes.map(node => [node.id, node.data.laneId])), [graph]);
  const validLink = useCallback((link: Connection | PhaseEdge) => !!link.source && !!link.target && link.source !== link.target && lane.get(link.source) === lane.get(link.target), [lane]);
  const rows = graph.lanes.length;
  const focus = `${graph.lanes.map(row => row.id).join(',')}:${graph.nodes.length}`;
  // The editor's side panel sits beside the map, so an editable map is tall enough for it.
  const height = Math.min(560, Math.max(editable ? 460 : 260, rows * 170 + 90));

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <section className={`rf-root ${className}`} data-animated={!paused} data-editable={editable} aria-label="نقشهٔ پیشرفت پروژه">
      <div className="rf-canvas" ref={canvas} dir="ltr" style={{ height }}>
        <ReactFlow<PhaseNode, PhaseEdge> nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
          onInit={setFlow} onNodesChange={onNodesChange}
          onNodeClick={(_, node) => (editable ? onSelect?.(node.id) : onOpenPhase?.(node.data.laneId, node.data.phaseId))}
          onPaneClick={() => onSelect?.(null)}
          onNodeDragStart={(_, node) => onSelect?.(node.id)}
          onNodeDragStop={(_, node) => onMoveNode?.(node.id, node.position)}
          onConnect={link => { if (link.source && link.target && validLink(link)) onConnectNodes?.(link.source, link.target); }}
          isValidConnection={validLink}
          nodesDraggable={editable} nodesConnectable={editable} elementsSelectable nodesFocusable edgesFocusable={false}
          deleteKeyCode={null} selectionKeyCode={null} multiSelectionKeyCode={null}
          minZoom={0.25} maxZoom={1.4} zoomOnScroll={false} zoomOnDoubleClick={false} preventScrolling={false} panOnScroll={false}
          aria-label="نقشهٔ پیشرفت پروژه">
          <PlaceMap width={width} height={height} focus={focus} />
        </ReactFlow>
        <div className="rf-tools" role="group" aria-label="کنترل‌های نقشه">
          <button type="button" aria-label="کوچک‌نمایی" onClick={() => void flow?.zoomOut()}>−</button>
          <button type="button" onClick={() => void flow?.fitView({ padding: 0.12, maxZoom: 1 })}>نمایش همه</button>
          <button type="button" aria-label="بزرگ‌نمایی" onClick={() => void flow?.zoomIn()}>+</button>
          <button type="button" onClick={() => setPaused(value => !value)} aria-pressed={paused}>{paused ? 'ادامهٔ حرکت' : 'توقف حرکت'}</button>
          {tools}
        </div>
      </div>
      <div className="rf-legend" dir="rtl">
        <span data-state="done"><i />انجام شد</span>
        <span data-state="active"><i />در حال انجام</span>
        <span data-state="todo"><i />شروع نشده</span>
        <span className="rf-legend-hint">
          {editable
            ? 'کارت‌ها را بکشید تا جابه‌جا شوند؛ از نقطهٔ سمت چپ یک کارت به کارت دیگر خط بکشید تا ترتیب فازها عوض شود.'
            : 'برای دیدن فازهای بعدی نقشه را به چپ بکشید؛ روی هر فاز بزنید تا قدم‌هایش را ببینید.'}
        </span>
      </div>
    </section>
  );
}
