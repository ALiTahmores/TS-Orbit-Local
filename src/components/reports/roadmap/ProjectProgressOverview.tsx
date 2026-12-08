import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown, ArrowUp, BookmarkPlus, Check, CheckCircle2, CircleDashed, Download, LayoutGrid, Link2, Map as MapIcon, Pencil, PlayCircle, Plus, Save, Trash2, Undo2, X,
} from 'lucide-react';
import { useProject } from '../../../context/ProjectContext';
import {
  buildRoadmapFlow, connectPhases, insertPhase, mapId, newPhase, nodeIdOf, placePhase, removePhase, resetLayout, roadmapExport, shiftPhase, splitNodeId,
} from '../../../lib/roadmapFlow';
import { ROADMAP_LIMITS, checklistProgress, type ChecklistPhase, type ChecklistStep, type TeamChecklist } from '../../../lib/teamRoadmaps';
import { num, percent, ProgressBar, ProgressRing } from '../../ui/dashboard-kit';

// React Flow is only needed on this page; keep it out of the main bundle.
const RoadmapFlow = lazy(() => import('../../ui/roadmap-flow'));

const field = 'w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15';
const ghost = 'inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors';
const solid = 'inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#155DFC] hover:bg-[#0E50D6] text-white text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors';
const iconButton = 'inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer';
const focusTitle = () => requestAnimationFrame(() => requestAnimationFrame(() => { const input = document.querySelector<HTMLInputElement>('[data-map-title]'); input?.focus(); input?.select(); }));

/** The parts of a phase the editor changes; ticks and positions are left as they are. */
const editable = (phase: ChecklistPhase) => JSON.stringify({ title: phase.title, description: phase.description || '', steps: phase.steps.map(step => ({ id: step.id, title: step.title, required: step.required !== false })) });

/** The selected phase's title, description and steps, saved together. */
const PhaseEditor: React.FC<{
  phase: ChecklistPhase; order: number; count: number; teamName: string; color: string;
  onSave: (phase: ChecklistPhase) => Promise<void>; onClose: () => void; onShift: (by: -1 | 1) => void; onDelete: () => void;
}> = ({ phase, order, count, teamName, color, onSave, onClose, onShift, onDelete }) => {
  const [draft, setDraft] = useState<ChecklistPhase>(() => structuredClone(phase));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  // A step just added gets the cursor once it is on screen.
  const [focusStep, setFocusStep] = useState<string | null>(null);
  useEffect(() => {
    if (!focusStep) return;
    const input = document.querySelector<HTMLInputElement>(`[data-map-step="${focusStep}"]`);
    if (input) { input.focus(); setFocusStep(null); }
  }, [focusStep, draft.steps]);
  const dirty = editable(draft) !== editable(phase);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  useEffect(() => { setDraft(structuredClone(phase)); setError(''); }, [phase.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Ticks made meanwhile by the team show up unless the manager is in the middle of an edit.
  useEffect(() => { if (!dirtyRef.current) setDraft(structuredClone(phase)); }, [phase]);

  const setStep = (id: string, change: Partial<ChecklistStep>) => setDraft(row => ({ ...row, steps: row.steps.map(step => step.id === id ? { ...step, ...change } : step) }));
  const addStep = (after?: string) => {
    if (draft.steps.length >= ROADMAP_LIMITS.steps) return;
    const step: ChecklistStep = { id: mapId('step'), title: '', required: true, completed: false };
    setDraft(row => {
      const at = after ? row.steps.findIndex(item => item.id === after) + 1 : row.steps.length;
      return { ...row, steps: [...row.steps.slice(0, at), step, ...row.steps.slice(at)] };
    });
    setFocusStep(step.id);
  };
  const save = async () => {
    const title = draft.title.trim();
    if (!title) { setError('عنوان فاز را بنویسید.'); return; }
    setSaving(true); setError('');
    try { await onSave({ ...phase, title, description: (draft.description || '').trim(), steps: draft.steps.map(step => ({ ...step, title: step.title.trim() })).filter(step => step.title) }); }
    catch { setError('ذخیرهٔ فاز انجام نشد؛ دوباره تلاش کنید.'); }
    finally { setSaving(false); }
  };

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-start justify-between gap-2 p-4 border-b border-slate-100 dark:border-slate-800">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[10.5px] font-bold text-slate-500 dark:text-slate-400"><i className="w-2 h-2 rounded-full shrink-0" style={{ background: color }} /><span className="truncate">{`فاز ${num(order)} از ${num(count)} — ${teamName}`}</span></p>
          <h3 className="mt-1 text-sm font-black text-slate-900 dark:text-white">ویرایش فاز</h3>
        </div>
        <div className="flex items-center shrink-0">
          <button type="button" className={iconButton} onClick={() => onShift(-1)} disabled={order === 1} aria-label="فاز قبل‌تر" title="یک فاز قبل‌تر"><ArrowUp size={15} /></button>
          <button type="button" className={iconButton} onClick={() => onShift(1)} disabled={order === count} aria-label="فاز بعدتر" title="یک فاز بعدتر"><ArrowDown size={15} /></button>
          <button type="button" className={iconButton} onClick={onClose} aria-label="بستن ویرایش" title="بستن"><X size={15} /></button>
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
        <label className="block space-y-1">
          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">عنوان فاز</span>
          <input data-map-title value={draft.title} maxLength={ROADMAP_LIMITS.title} onChange={event => setDraft(row => ({ ...row, title: event.target.value }))}
            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void save(); } }} className={`${field} h-9`} placeholder="مثلاً طراحی و پیاده‌سازی" />
        </label>
        <label className="block space-y-1">
          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">توضیح</span>
          <textarea value={draft.description || ''} maxLength={ROADMAP_LIMITS.description} rows={2} onChange={event => setDraft(row => ({ ...row, description: event.target.value }))} className={`${field} py-2 leading-6 resize-none`} placeholder="این فاز چه چیزی را تحویل می‌دهد؟" />
        </label>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{`قدم‌ها (${num(draft.steps.length)})`}</span>
            <span className="text-[10px] text-slate-400">تیک‌ها با ویرایش از بین نمی‌روند</span>
          </div>
          {draft.steps.length === 0 && <p className="text-[11px] text-slate-400 py-1">این فاز هنوز قدمی ندارد.</p>}
          {draft.steps.map(step => (
            <div key={step.id} className="flex items-center gap-1.5">
              <span title={step.completed ? 'انجام شده' : 'انجام نشده'} className={`shrink-0 w-4 h-4 rounded-full border inline-flex items-center justify-center ${step.completed ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-slate-300 dark:border-slate-600'}`}>{step.completed && <Check size={10} strokeWidth={3} />}</span>
              <input data-map-step={step.id} value={step.title} maxLength={ROADMAP_LIMITS.stepTitle} placeholder="عنوان قدم" onChange={event => setStep(step.id, { title: event.target.value })}
                onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addStep(step.id); } }} className={`${field} h-8 flex-1 min-w-0`} />
              <button type="button" onClick={() => setStep(step.id, { required: step.required === false })} title="ضروری یا اختیاری بودن قدم"
                className={`shrink-0 h-8 px-2 rounded-lg text-[10px] font-bold border cursor-pointer ${step.required === false ? 'border-slate-200 dark:border-slate-700 text-slate-500' : 'border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300'}`}>
                {step.required === false ? 'اختیاری' : 'ضروری'}
              </button>
              <button type="button" className={`${iconButton} shrink-0 hover:!text-rose-600`} onClick={() => setDraft(row => ({ ...row, steps: row.steps.filter(item => item.id !== step.id) }))} aria-label="حذف قدم" title="حذف قدم"><Trash2 size={14} /></button>
            </div>
          ))}
          <button type="button" onClick={() => addStep()} disabled={draft.steps.length >= ROADMAP_LIMITS.steps}
            className="w-full h-9 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:border-blue-400 hover:text-blue-600 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40">
            <Plus size={14} />افزودن قدم
          </button>
        </div>
        {error && <p role="alert" className="text-[11px] font-bold text-rose-600">{error}</p>}
      </div>
      <div className="flex items-center gap-2 p-4 border-t border-slate-100 dark:border-slate-800">
        <button type="button" className={solid} onClick={() => void save()} disabled={!dirty || saving}><Save size={14} />{saving ? 'در حال ذخیره…' : 'ذخیرهٔ فاز'}</button>
        {dirty && <button type="button" className={ghost} onClick={() => setDraft(structuredClone(phase))}>انصراف</button>}
        <button type="button" className={`${ghost} ms-auto hover:!text-rose-600`} onClick={onDelete}><Trash2 size={14} />حذف فاز</button>
      </div>
    </div>
  );
};

interface OverviewProps {
  projectId: string;
  projectTitle: string;
  lists: TeamChecklist[];
  /** The team checklist shown on the map, or "all". */
  filter: string;
  onFilter: (filter: string) => void;
  /** Managers edit the roadmaps right on the map. */
  canEdit: boolean;
  onOpenTeam: (teamId: string) => void;
  onAddRoadmap: () => void;
  /** A card to select once it appears (for example the first phase of a roadmap just added). */
  focusNode?: string | null;
}

/**
 * The first thing on the roadmap page: how far the whole project is, phase by
 * phase and team by team. For managers the map is also the editor: phases are
 * added, edited, moved, linked in a new order or removed, with undo and export.
 */
export const ProjectProgressOverview: React.FC<OverviewProps> = ({ projectId, projectTitle, lists, filter, onFilter, canEdit, onOpenTeam, onAddRoadmap, focusNode }) => {
  const { updateProjectChecklist, removeProjectChecklist, updateOrgTeam, teams } = useProject();
  const visible = useMemo(() => (filter === 'all' ? lists : lists.filter(list => list.id === filter)), [lists, filter]);
  const graph = useMemo(() => buildRoadmapFlow(visible), [visible]);
  const overall = useMemo(() => buildRoadmapFlow(lists), [lists]);
  const teamOf = (listId: string) => lists.find(list => list.id === listId)?.teamId || '';

  const [selected, setSelected] = useState<string | null>(null);
  const [history, setHistory] = useState<{ listId: string; phases: ChecklistPhase[]; label: string }[]>([]);
  const [notice, setNotice] = useState<{ tone: 'error' | 'ok'; text: string } | null>(null);
  const [link, setLink] = useState({ from: '', to: '' });
  useEffect(() => { setSelected(null); setHistory([]); setNotice(null); }, [projectId]);
  useEffect(() => { if (focusNode) setSelected(focusNode); }, [focusNode]);

  const pick = selected ? splitNodeId(selected) : null;
  const selectedList = pick ? lists.find(list => list.id === pick.listId) : undefined;
  const selectedIndex = selectedList ? selectedList.phases.findIndex(phase => phase.id === pick?.phaseId) : -1;
  const selectedPhase = selectedList && selectedIndex >= 0 ? selectedList.phases[selectedIndex] : undefined;
  // A card that disappears (deleted, or its team hidden by the filter) is no longer selected.
  useEffect(() => {
    if (selected && (!selectedPhase || !visible.some(list => list.id === selectedList?.id))) setSelected(null);
  }, [selected, selectedPhase, selectedList, visible]);
  useEffect(() => { if (!notice || notice.tone !== 'ok') return; const timer = window.setTimeout(() => setNotice(null), 3500); return () => window.clearTimeout(timer); }, [notice]);

  const save = async (listId: string, phases: ChecklistPhase[], label: string) => {
    const list = lists.find(row => row.id === listId);
    if (!list || phases === list.phases) return;
    setHistory(previous => [...previous.slice(-39), { listId, phases: list.phases, label }]);
    try { await updateProjectChecklist(projectId, listId, phases); }
    catch (error: any) { setNotice({ tone: 'error', text: error?.message || 'ذخیرهٔ تغییر انجام نشد.' }); throw error; }
  };
  const quiet = (work: Promise<void>) => { void work.catch(() => {}); };
  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    setHistory(previous => previous.slice(0, -1));
    void updateProjectChecklist(projectId, last.listId, last.phases)
      .then(() => setNotice({ tone: 'ok', text: `«${last.label}» برگردانده شد.` }))
      .catch(() => setNotice({ tone: 'error', text: 'بازگردانی انجام نشد.' }));
  };

  // The lane a new phase goes to: the selected card's team, else the team on the map, else the first.
  const targetList = selectedList || visible[0];
  const addPhase = (list = targetList, afterId: string | null = selectedList?.id === targetList?.id ? selectedPhase?.id || null : null) => {
    if (!list) return;
    if (list.phases.length >= ROADMAP_LIMITS.phases) { setNotice({ tone: 'error', text: `هر نقشهٔ راه حداکثر ${num(ROADMAP_LIMITS.phases)} فاز دارد.` }); return; }
    const phase = newPhase(`فاز ${num(list.phases.length + 1)}`);
    quiet(save(list.id, insertPhase(list.phases, afterId, phase), 'افزودن فاز'));
    setSelected(nodeIdOf(list.id, phase.id));
    focusTitle();
  };
  const deletePhase = (listId: string, phaseId: string) => {
    const list = lists.find(row => row.id === listId), phase = list?.phases.find(row => row.id === phaseId);
    if (!list || !phase) return;
    if (list.phases.length === 1) { setNotice({ tone: 'error', text: 'هر نقشهٔ راه دست‌کم یک فاز دارد؛ برای برداشتن کل نقشهٔ راه از «حذف از پروژه» استفاده کنید.' }); return; }
    const ticked = phase.steps.filter(step => step.completed).length;
    if (!window.confirm(ticked ? `فاز «${phase.title}» با ${num(ticked)} قدم انجام‌شده حذف شود؟` : `فاز «${phase.title}» حذف شود؟`)) return;
    setSelected(null);
    quiet(save(listId, removePhase(list.phases, phaseId), 'حذف فاز'));
  };
  const connect = (sourceId: string, targetId: string) => {
    const source = splitNodeId(sourceId), target = splitNodeId(targetId);
    const list = lists.find(row => row.id === source.listId);
    if (!list || source.listId !== target.listId) { setNotice({ tone: 'error', text: 'فقط فازهای یک تیم به هم وصل می‌شوند.' }); return; }
    const next = connectPhases(list.phases, source.phaseId, target.phaseId);
    if (next === list.phases) { setNotice({ tone: 'ok', text: 'این دو فاز همین حالا پشت سر هم هستند.' }); return; }
    quiet(save(list.id, next, 'تغییر ترتیب فازها').then(() => setNotice({ tone: 'ok', text: 'ترتیب فازها به‌روز شد.' })));
  };
  const move = (nodeId: string, position: { x: number; y: number }) => {
    const { listId, phaseId } = splitNodeId(nodeId);
    const list = lists.find(row => row.id === listId), node = graph.nodes.find(row => row.id === nodeId);
    if (!list || !node) return;
    if (Math.round(position.x) === node.position.x && Math.round(position.y) === node.position.y) return;
    const point = { x: Math.round(position.x), y: Math.round(position.y - node.data.rowY) };
    quiet(save(listId, placePhase(list.phases, phaseId, point), 'جابه‌جایی کارت'));
  };
  const relayout = () => {
    const placed = visible.filter(list => list.phases.some(phase => phase.position));
    if (!placed.length) { setNotice({ tone: 'ok', text: 'کارت‌ها همین حالا در چیدمان خودکار هستند.' }); return; }
    for (const list of placed) quiet(save(list.id, resetLayout(list.phases), 'چیدمان خودکار'));
  };
  const exportJson = () => {
    const blob = new Blob([JSON.stringify(roadmapExport(projectTitle, visible), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob), anchor = document.createElement('a');
    anchor.href = url; anchor.download = `roadmap-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(anchor); anchor.click(); anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const saveAsTemplate = async (list: TeamChecklist) => {
    const team = teams.find((row: any) => row.id === list.teamId);
    if (!team) { setNotice({ tone: 'error', text: 'تیم این نقشهٔ راه دیگر وجود ندارد.' }); return; }
    if (!window.confirm(`الگوی نقشهٔ راه «${team.name}» با همین نسخه جایگزین شود؟ پروژه‌های بعدی این تیم از این نسخه شروع می‌کنند.`)) return;
    try {
      await updateOrgTeam(team.id, { roadmap: { phases: list.phases.map(phase => ({ id: phase.id, title: phase.title, description: phase.description || '', steps: phase.steps.map(step => ({ id: step.id, title: step.title, required: step.required !== false })) })) } });
      setNotice({ tone: 'ok', text: `الگوی «${team.name}» به‌روز شد.` });
    } catch { setNotice({ tone: 'error', text: 'ذخیرهٔ الگوی تیم انجام نشد.' }); }
  };
  const removeList = async (list: TeamChecklist) => {
    const done = checklistProgress(list).done;
    if (!window.confirm(done ? `نقشهٔ راه «${list.teamName}» با ${num(done)} قدم انجام‌شده از این پروژه حذف شود؟ این کار بازگشت ندارد.` : `نقشهٔ راه «${list.teamName}» از این پروژه حذف شود؟`)) return;
    try { await removeProjectChecklist(projectId, list.id); setHistory(previous => previous.filter(entry => entry.listId !== list.id)); if (filter === list.id) onFilter('all'); }
    catch { setNotice({ tone: 'error', text: 'حذف نقشهٔ راه انجام نشد.' }); }
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    const target = event.target as HTMLElement;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
    if (event.key === 'Delete' && pick && selectedPhase) { event.preventDefault(); deletePhase(pick.listId, pick.phaseId); }
    if (event.key.toLowerCase() === 'z' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); undo(); }
  };

  const options = graph.nodes.map(node => ({ id: node.id, lane: node.data.laneId, label: filter === 'all' ? `${node.data.laneName} — ${node.data.title}` : `${num(node.data.order)}. ${node.data.title}` }));
  const linkTargets = options.filter(option => link.from && option.lane === splitNodeId(link.from).listId && option.id !== link.from);

  return (
    <section className="space-y-4" aria-labelledby="project-progress-title">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <ProgressRing value={overall.totals.percent} size={54} stroke={6} label={percent(overall.totals.percent)} />
          <div className="min-w-0 space-y-1">
            <h2 id="project-progress-title" className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2"><MapIcon size={18} className="text-blue-600 dark:text-blue-400" />نمای کلی پیشرفت پروژه</h2>
            <p className="text-xs leading-6 text-slate-500 dark:text-slate-400">{`${num(overall.totals.stepsDone)} از ${num(overall.totals.steps)} قدم نقشهٔ راه انجام شده است؛ ${num(lists.length)} تیم روی این پروژه کار می‌کنند.`}</p>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 shrink-0">
          {[
            { icon: CheckCircle2, label: 'فاز انجام‌شده', value: overall.totals.done, tone: 'text-emerald-600 dark:text-emerald-400' },
            { icon: PlayCircle, label: 'فاز در حال انجام', value: overall.totals.active, tone: 'text-blue-600 dark:text-blue-400' },
            { icon: CircleDashed, label: 'فاز باقی‌مانده', value: overall.totals.todo, tone: 'text-slate-500 dark:text-slate-400' },
          ].map(item => (
            <div key={item.label} className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-100 dark:border-slate-800/80 min-w-[96px]">
              <span className={`flex items-center gap-1 text-[10px] font-bold ${item.tone}`}><item.icon size={12} />{item.label}</span>
              <span className="text-lg font-black text-slate-900 dark:text-white tabular-nums">{num(item.value)}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Per-team progress doubles as the team filter for the map. */}
      <div role="tablist" aria-label="فیلتر تیم‌ها" className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <button type="button" role="tab" aria-selected={filter === 'all'} onClick={() => onFilter('all')}
          className={`text-start p-3 rounded-2xl border transition-colors cursor-pointer ${filter === 'all' ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-500/10' : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900/60'}`}>
          <span className="flex items-center justify-between gap-2 text-xs font-bold text-slate-800 dark:text-slate-100"><span>همهٔ تیم‌ها</span><span className="tabular-nums">{percent(overall.totals.percent)}</span></span>
          <ProgressBar value={overall.totals.percent} className="mt-2" />
          <span className="block mt-1.5 text-[10.5px] text-slate-500 dark:text-slate-400">{`${num(overall.totals.phases)} فاز در ${num(lists.length)} نقشهٔ راه`}</span>
        </button>
        {overall.lanes.map(lane => (
          <button key={lane.id} type="button" role="tab" aria-selected={filter === lane.id} onClick={() => onFilter(lane.id)}
            className={`text-start p-3 rounded-2xl border transition-colors cursor-pointer ${filter === lane.id ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-500/10' : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900/60'}`}>
            <span className="flex items-center justify-between gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
              <span className="flex items-center gap-1.5 min-w-0"><i className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: lane.color }} /><span className="truncate">{lane.name}</span></span>
              <span className="tabular-nums">{percent(lane.percent)}</span>
            </span>
            <ProgressBar value={lane.percent} tone={lane.percent === 100 ? 'emerald' : 'blue'} className="mt-2" />
            <span className="block mt-1.5 text-[10.5px] text-slate-500 dark:text-slate-400 truncate">{lane.currentPhase ? `اکنون: ${lane.currentPhase}` : 'همهٔ فازها انجام شده است'}</span>
          </button>
        ))}
        {canEdit && (
          <button type="button" onClick={onAddRoadmap}
            className="p-3 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50/40 dark:hover:bg-blue-500/5 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors min-h-[84px]">
            <Plus size={16} />نقشهٔ راه برای تیم دیگر
          </button>
        )}
      </div>

      {!canEdit ? (
        <Suspense fallback={<div className="h-[320px] rounded-[20px] border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/40 animate-pulse" aria-label="در حال بارگذاری نقشه" />}>
          <RoadmapFlow graph={graph} onOpenPhase={laneId => onOpenTeam(teamOf(laneId))} />
        </Suspense>
      ) : (
        <div data-tour="roadmap-editor" className="rounded-[20px] border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-[#0d121f]" onKeyDown={onKeyDown}>
          {/* Canvas header: what is being edited, add, undo and export. */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-100 dark:border-slate-800">
            <div className="min-w-0">
              <p className="text-sm font-black text-slate-900 dark:text-white">بوم نقشهٔ راه</p>
              <p className="text-[10.5px] font-bold text-slate-400 truncate">{`${filter === 'all' ? 'همهٔ تیم‌ها' : visible[0]?.teamName || ''} — کارت‌ها را بکشید، وصل کنید یا ویرایش کنید`}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={ghost} onClick={() => addPhase()} disabled={!targetList}><Plus size={14} />افزودن فاز</button>
              <button type="button" className={ghost} onClick={undo} disabled={!history.length} title={history.length ? `بازگردانی «${history[history.length - 1].label}»` : undefined}><Undo2 size={14} />بازگردانی ویرایش</button>
              <button type="button" className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold hover:opacity-90 cursor-pointer" onClick={exportJson}><Download size={14} />خروجی JSON</button>
            </div>
          </div>

          <div className="grid lg:grid-cols-[minmax(0,1fr)_320px]">
            <Suspense fallback={<div className="h-[320px] bg-slate-50 dark:bg-slate-900/40 animate-pulse" aria-label="در حال بارگذاری نقشه" />}>
              <RoadmapFlow graph={graph} editable selectedId={selected} onSelect={setSelected} onMoveNode={move} onConnectNodes={connect} className="!rounded-none !border-0" />
            </Suspense>

            {/* Side panel: the selected phase, else every roadmap on the map with its phases. It never makes the row taller than the map. */}
            <aside className="relative min-h-[320px] lg:min-h-0 border-t lg:border-t-0 lg:border-s border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/30">
              <div className="lg:absolute lg:inset-0 flex flex-col">
                {selectedPhase && selectedList ? (
                  <PhaseEditor phase={selectedPhase} order={selectedIndex + 1} count={selectedList.phases.length} teamName={selectedList.teamName} color={selectedList.color || '#2563EB'}
                    onSave={phase => save(selectedList.id, selectedList.phases.map(row => row.id === phase.id ? phase : row), 'ویرایش فاز').then(() => setNotice({ tone: 'ok', text: `فاز «${phase.title}» ذخیره شد.` }))}
                    onClose={() => setSelected(null)}
                    onShift={by => quiet(save(selectedList.id, shiftPhase(selectedList.phases, selectedPhase.id, by), 'تغییر ترتیب فازها'))}
                    onDelete={() => deletePhase(selectedList.id, selectedPhase.id)} />
                ) : (
                  <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
                    <div>
                      <p className="text-sm font-black text-slate-900 dark:text-white">فازهای نقشهٔ راه</p>
                      <p className="mt-1 text-[11px] leading-5 text-slate-500 dark:text-slate-400">یک فاز را انتخاب کنید تا عنوان، توضیح و قدم‌هایش را ویرایش کنید.</p>
                    </div>
                    {visible.map(list => {
                      const progress = checklistProgress(list);
                      return (
                        <div key={list.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden">
                          <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-slate-100 dark:border-slate-800">
                            <span className="flex items-center gap-1.5 min-w-0 text-xs font-black text-slate-800 dark:text-slate-100"><i className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: list.color || '#2563EB' }} /><span className="truncate">{list.teamName}</span></span>
                            <span className="text-[10.5px] font-bold text-slate-500 tabular-nums">{percent(progress.percent)}</span>
                          </div>
                          <ol className="py-1">
                            {list.phases.map((phase, index) => {
                              const done = phase.steps.filter(step => step.completed).length;
                              return (
                                <li key={phase.id}>
                                  <button type="button" onClick={() => setSelected(nodeIdOf(list.id, phase.id))}
                                    className="w-full flex items-center gap-2 px-3 py-1.5 text-start hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer group">
                                    <span className="shrink-0 w-5 h-5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-500 inline-flex items-center justify-center">{num(index + 1)}</span>
                                    <span className="flex-1 min-w-0 truncate text-[11.5px] font-semibold text-slate-700 dark:text-slate-200">{phase.title}</span>
                                    <span className="shrink-0 text-[10px] text-slate-400 tabular-nums">{`${num(done)}/${num(phase.steps.length)}`}</span>
                                    <Pencil size={12} className="shrink-0 text-slate-300 group-hover:text-blue-500" />
                                  </button>
                                </li>
                              );
                            })}
                          </ol>
                          <div className="flex items-center gap-1 px-2 py-2 border-t border-slate-100 dark:border-slate-800">
                            <button type="button" className="inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 cursor-pointer disabled:opacity-40"
                              disabled={list.phases.length >= ROADMAP_LIMITS.phases} onClick={() => addPhase(list, null)}>
                              <Plus size={13} />فاز
                            </button>
                            <button type="button" className="inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer" onClick={() => void saveAsTemplate(list)} title="این نسخه، الگوی نقشهٔ راه تیم شود">
                              <BookmarkPlus size={13} />الگوی تیم
                            </button>
                            <button type="button" className="ms-auto inline-flex items-center gap-1 h-7 px-2 rounded-lg text-[11px] font-bold text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 cursor-pointer" onClick={() => void removeList(list)}>
                              <Trash2 size={13} />حذف از پروژه
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    <button type="button" onClick={onAddRoadmap}
                      className="w-full h-10 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:border-blue-400 hover:text-blue-600 inline-flex items-center justify-center gap-1.5 cursor-pointer">
                      <Plus size={14} />نقشهٔ راه برای تیم دیگر
                    </button>
                  </div>
                )}
              </div>
            </aside>
          </div>

          {/* Bottom bar: pick a phase, and link two phases to set their order. */}
          <div className="border-t border-slate-100 dark:border-slate-800 px-4 py-3 space-y-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 shrink-0">درج بعد از / فاز انتخاب‌شده</span>
              <select aria-label="فاز انتخاب‌شده" value={selected || ''} onChange={event => setSelected(event.target.value || null)} className={`${field} h-9 flex-1 min-w-[180px] cursor-pointer`}>
                <option value="">انتخاب فاز…</option>
                {options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
              <button type="button" className={ghost} disabled={!selectedPhase} onClick={focusTitle}><Pencil size={14} />ویرایش فاز</button>
              <button type="button" className={`${ghost} hover:!text-rose-600`} disabled={!selectedPhase} onClick={() => pick && deletePhase(pick.listId, pick.phaseId)}><Trash2 size={14} />حذف فاز</button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 shrink-0">اتصال</span>
              <select aria-label="فاز مبدأ" value={link.from} onChange={event => setLink({ from: event.target.value, to: '' })} className={`${field} h-9 flex-1 min-w-[160px] cursor-pointer`}>
                <option value="">از فاز…</option>
                {options.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
              <span aria-hidden="true" className="text-slate-400">←</span>
              <select aria-label="فاز مقصد" value={link.to} disabled={!link.from} onChange={event => setLink(previous => ({ ...previous, to: event.target.value }))} className={`${field} h-9 flex-1 min-w-[160px] cursor-pointer disabled:opacity-50`}>
                <option value="">به فاز…</option>
                {linkTargets.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
              </select>
              <button type="button" className={ghost} disabled={!link.from || !link.to} onClick={() => { connect(link.from, link.to); setLink({ from: '', to: '' }); }}><Link2 size={14} />اتصال فازها</button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <details className="text-[11px] text-slate-500 dark:text-slate-400">
                <summary className="cursor-pointer font-bold">راهنمای ویرایش نقشه</summary>
                <ul className="mt-2 space-y-1 list-disc ps-4 leading-5">
                  <li>کارت‌ها را بکشید تا جایشان عوض شود؛ جای جدید برای همهٔ اعضای تیم ذخیره می‌شود.</li>
                  <li>از نقطهٔ سمت چپ یک کارت به کارت دیگر همان تیم خط بکشید: کارت مقصد درست بعد از مبدأ قرار می‌گیرد.</li>
                  <li>روی کارت بزنید تا در پنل کناری عنوان، توضیح و قدم‌هایش را ویرایش کنید. کلید Delete فاز انتخاب‌شده را حذف می‌کند.</li>
                  <li>Ctrl+Z آخرین تغییر را برمی‌گرداند. تیک‌های تیم با ویرایش از بین نمی‌روند.</li>
                </ul>
              </details>
              <button type="button" onClick={relayout} className="inline-flex items-center gap-1.5 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"><LayoutGrid size={13} />بازگردانی چیدمان خودکار</button>
            </div>
            {notice && <p role={notice.tone === 'error' ? 'alert' : 'status'} className={`text-[11px] font-bold ${notice.tone === 'error' ? 'text-rose-600' : 'text-emerald-600 dark:text-emerald-400'}`}>{notice.text}</p>}
          </div>
        </div>
      )}
    </section>
  );
};
