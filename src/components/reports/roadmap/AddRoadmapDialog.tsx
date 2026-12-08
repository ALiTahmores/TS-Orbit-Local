import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, X } from 'lucide-react';
import { useProject } from '../../../context/ProjectContext';
import { DEFAULT_TEAMS, roadmapStepCount, teamRoadmap, type ChecklistPhase, type TeamChecklist, type TeamRoadmap } from '../../../lib/teamRoadmaps';
import { mapId } from '../../../lib/roadmapFlow';
import { num } from '../../ui/dashboard-kit';

const COLORS = ['#2563EB', '#7C3AED', '#059669', '#DB2777', '#EA580C', '#0891B2', '#CA8A04', '#475569'];
const field = 'w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15';

/** One phase with one step: the smallest roadmap a team can start from (a roadmap needs a step to be activated). */
const blankRoadmap = (): TeamRoadmap => ({ phases: [{ id: mapId('phase'), title: 'شروع کار', description: '', steps: [{ id: mapId('step'), title: 'اولین قدم این تیم', required: true }] }] });
const asChecklist = (roadmap: TeamRoadmap): ChecklistPhase[] => roadmap.phases.map(phase => ({ ...phase, position: null, steps: phase.steps.map(step => ({ ...step, completed: false })) }));

/**
 * Adds a roadmap to the project for a team that has none here yet: an existing
 * team or a new one, starting from the team's own roadmap, a ready-made template
 * or a blank roadmap that is then shaped on the map.
 */
export const AddRoadmapDialog: React.FC<{ projectId: string; lists: TeamChecklist[]; onClose: () => void; onCreated: (checklist: TeamChecklist) => void }> = ({ projectId, lists, onClose, onCreated }) => {
  const { teams, createOrgTeam, updateOrgTeam, addProjectChecklist, updateProjectChecklist } = useProject();
  const free = useMemo(() => teams.filter((team: any) => !lists.some(list => list.teamId === team.id)), [teams, lists]);
  const [mode, setMode] = useState<'existing' | 'new'>(free.length ? 'existing' : 'new');
  const [teamId, setTeamId] = useState<string>(free[0]?.id || '');
  const [name, setName] = useState('');
  const [color, setColor] = useState(COLORS[1]);
  const team = mode === 'existing' ? free.find((row: any) => row.id === teamId) : undefined;
  const own = team ? teamRoadmap(team) : null;
  const hasOwn = !!own && roadmapStepCount(own) > 0;
  const [source, setSource] = useState('blank');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // A team that already has a roadmap starts from it unless another start is chosen.
  useEffect(() => { setSource(hasOwn ? 'team' : 'blank'); }, [teamId, mode, hasOwn]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const chosen = (): TeamRoadmap => {
    if (source === 'team' && own) return own;
    const template = DEFAULT_TEAMS.find(row => `template:${row.key}` === source);
    return template ? structuredClone(template.roadmap) : blankRoadmap();
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (mode === 'new' && !name.trim()) { setError('نام تیم را بنویسید.'); return; }
    if (mode === 'existing' && !team) { setError('یک تیم انتخاب کنید.'); return; }
    setBusy(true); setError('');
    try {
      const roadmap = chosen();
      let id = team?.id as string | undefined;
      if (mode === 'new') {
        const created = await createOrgTeam({ name: name.trim(), color, roadmap });
        if (!created?.id) throw new Error('ساخت تیم انجام نشد.');
        id = created.id;
      } else if (!hasOwn) {
        // A team without a roadmap gets the chosen one as its own.
        await updateOrgTeam(id!, { roadmap });
      }
      const checklist = await addProjectChecklist(projectId, id!);
      // The team keeps its own roadmap; this project starts from the chosen one.
      if (mode === 'existing' && hasOwn && source !== 'team') {
        const phases = asChecklist(roadmap);
        await updateProjectChecklist(projectId, checklist.id, phases);
        onCreated({ ...checklist, phases });
      } else onCreated(checklist);
    } catch (failure: any) {
      setError(failure?.message || 'افزودن نقشهٔ راه انجام نشد.');
      setBusy(false);
    }
  };

  const choice = (active: boolean) => `flex-1 h-10 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${active ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'}`;

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm font-vazirmatn" dir="rtl" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <form onSubmit={event => void submit(event)} role="dialog" aria-modal="true" aria-labelledby="add-roadmap-title"
        className="w-full max-w-md rounded-3xl bg-white dark:bg-[#111322] border border-slate-200 dark:border-slate-800 shadow-2xl text-start">
        <div className="flex items-start justify-between gap-3 p-5 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h2 id="add-roadmap-title" className="text-base font-black text-slate-900 dark:text-white">نقشهٔ راه برای تیم دیگر</h2>
            <p className="mt-1 text-xs leading-6 text-slate-500 dark:text-slate-400">تیم را انتخاب کنید یا بسازید؛ بعد از افزودن، فازها را روی نقشه ویرایش کنید.</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="بستن" className="shrink-0 w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center cursor-pointer"><X size={16} /></button>
        </div>
        <div className="p-5 space-y-4">
          <div className="flex gap-2">
            <button type="button" className={choice(mode === 'existing')} disabled={!free.length} onClick={() => setMode('existing')}>تیم موجود</button>
            <button type="button" className={choice(mode === 'new')} onClick={() => setMode('new')}>تیم جدید</button>
          </div>
          {mode === 'existing' ? (
            <label className="block space-y-1.5">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">تیم</span>
              <select value={teamId} onChange={event => setTeamId(event.target.value)} className={`${field} cursor-pointer`}>
                {free.map((row: any) => <option key={row.id} value={row.id}>{row.name}</option>)}
              </select>
            </label>
          ) : (
            <>
              <label className="block space-y-1.5">
                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">نام تیم</span>
                <input autoFocus value={name} maxLength={120} onChange={event => setName(event.target.value)} className={field} placeholder="مثلاً تیم تولید ویدیو" />
              </label>
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">رنگ تیم</span>
                <div className="flex flex-wrap gap-2">
                  {COLORS.map(value => (
                    <button key={value} type="button" onClick={() => setColor(value)} aria-label={`رنگ ${value}`} aria-pressed={color === value}
                      className={`w-7 h-7 rounded-full cursor-pointer ring-offset-2 ring-offset-white dark:ring-offset-[#111322] ${color === value ? 'ring-2 ring-blue-500' : ''}`} style={{ background: value }} />
                  ))}
                </div>
              </div>
            </>
          )}
          <label className="block space-y-1.5">
            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">شروع نقشهٔ راه از</span>
            <select value={source} onChange={event => setSource(event.target.value)} className={`${field} cursor-pointer`}>
              {hasOwn && own && <option value="team">{`نقشهٔ راه فعلی همین تیم (${num(own.phases.length)} فاز)`}</option>}
              {DEFAULT_TEAMS.map(row => <option key={row.key} value={`template:${row.key}`}>{`الگوی آمادهٔ «${row.name}» (${num(row.roadmap.phases.length)} فاز)`}</option>)}
              <option value="blank">خالی؛ فازها را خودم روی نقشه می‌سازم</option>
            </select>
          </label>
          {error && <p role="alert" className="text-[11px] font-bold text-rose-600">{error}</p>}
        </div>
        <div className="flex items-center gap-2 p-5 pt-0">
          <button type="submit" disabled={busy} className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#155DFC] hover:bg-[#0E50D6] text-white text-xs font-bold disabled:opacity-50 cursor-pointer"><Plus size={15} />{busy ? 'در حال افزودن…' : 'افزودن نقشهٔ راه'}</button>
          <button type="button" onClick={onClose} disabled={busy} className="h-10 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">انصراف</button>
        </div>
      </form>
    </div>,
    document.body,
  );
};
