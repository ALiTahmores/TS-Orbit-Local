import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, BookmarkPlus, Check, ChevronDown, Plus, Save, Trash2, X } from 'lucide-react';
import { mapId, newPhase } from '../../../lib/roadmapFlow';
import { ROADMAP_LIMITS, type ChecklistPhase, type ChecklistStep } from '../../../lib/teamRoadmaps';

const fa = (value: number) => value.toLocaleString('fa-IR');
const field = 'w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15';
const iconBase = 'items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer';
// Step reordering is left to wider screens, where the row has room for it.
const wideIconButton = `hidden sm:inline-flex ${iconBase}`;
const iconButton = 'inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer';
const ghost = 'inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors';
const solid = 'inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-xl bg-[#155DFC] hover:bg-[#0E50D6] text-white text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors';

const swap = <T,>(rows: T[], index: number, by: -1 | 1): T[] => {
  const to = index + by;
  if (to < 0 || to >= rows.length) return rows;
  const next = rows.slice();
  [next[index], next[to]] = [next[to], next[index]];
  return next;
};

/** What a save changes: titles, descriptions, order and steps (ticks and map places stay as they are). */
const shape = (phases: ChecklistPhase[]) => JSON.stringify(phases.map(phase => ({
  id: phase.id, title: phase.title, description: phase.description || '',
  steps: phase.steps.map(step => ({ id: step.id, title: step.title, required: step.required !== false })),
})));

export interface RoadmapListEditorProps {
  teamName: string;
  color?: string;
  phases: ChecklistPhase[];
  /** "template": the team's own roadmap, not yet active in this project. */
  mode: 'checklist' | 'template';
  onSave: (phases: ChecklistPhase[], options: { asTemplate: boolean }) => Promise<void>;
  onClose: () => void;
  /** Removes the roadmap from the project (checklists only). */
  onRemove?: () => void;
  /** Reports unsaved edits, so the page can ask before they are thrown away. */
  onDirtyChange?: (dirty: boolean) => void;
  /** Can the edited version also become the team's template? */
  canSaveTemplate?: boolean;
}

/**
 * A team's whole roadmap as an editable list: phases and their steps are
 * written, reordered, added and removed, then saved together.
 */
export const RoadmapListEditor: React.FC<RoadmapListEditorProps> = ({ teamName, color = '#2563EB', phases, mode, onSave, onClose, onRemove, onDirtyChange, canSaveTemplate }) => {
  const [draft, setDraft] = useState<ChecklistPhase[]>(() => structuredClone(phases));
  const [open, setOpen] = useState<Set<string>>(() => new Set(phases.slice(0, 1).map(phase => phase.id)));
  const [asTemplate, setAsTemplate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [missing, setMissing] = useState<Set<string>>(new Set());
  const [focus, setFocus] = useState<string | null>(null);
  const dirty = shape(draft) !== shape(phases) || asTemplate;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);
  // Ticks the team makes meanwhile show up while nothing is being edited.
  useEffect(() => { if (!dirtyRef.current) setDraft(structuredClone(phases)); }, [phases]);
  // A phase or step just added gets the cursor once it is on screen.
  useEffect(() => {
    if (!focus) return;
    const input = document.querySelector<HTMLInputElement>(`[data-roadmap-input="${focus}"]`);
    if (input) { input.focus(); input.select(); setFocus(null); }
  }, [focus, draft, open]);

  const toggle = (id: string) => setOpen(rows => { const next = new Set(rows); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const setPhase = (id: string, change: (phase: ChecklistPhase) => ChecklistPhase) => setDraft(rows => rows.map(phase => phase.id === id ? change(phase) : phase));
  const setStep = (phaseId: string, stepId: string, change: Partial<ChecklistStep>) =>
    setPhase(phaseId, phase => ({ ...phase, steps: phase.steps.map(step => step.id === stepId ? { ...step, ...change } : step) }));

  const addPhase = (after?: string) => {
    if (draft.length >= ROADMAP_LIMITS.phases) return;
    const phase = { ...newPhase(''), position: null };
    setDraft(rows => {
      const at = after ? rows.findIndex(row => row.id === after) + 1 : rows.length;
      return [...rows.slice(0, at), phase, ...rows.slice(at)];
    });
    setOpen(rows => new Set(rows).add(phase.id));
    setFocus(phase.id);
  };
  const removePhase = (phase: ChecklistPhase) => {
    if (draft.length <= 1) { setError('نقشهٔ راه دست‌کم یک فاز لازم دارد.'); return; }
    const done = phase.steps.filter(step => step.completed).length;
    if (done && !window.confirm(`فاز «${phase.title || 'بدون عنوان'}» ${fa(done)} قدم انجام‌شده دارد. حذف شود؟`)) return;
    setDraft(rows => rows.filter(row => row.id !== phase.id));
  };
  const addStep = (phaseId: string, after?: string) => {
    const step: ChecklistStep = { id: mapId('step'), title: '', required: true, completed: false };
    setPhase(phaseId, phase => {
      if (phase.steps.length >= ROADMAP_LIMITS.steps) return phase;
      const at = after ? phase.steps.findIndex(row => row.id === after) + 1 : phase.steps.length;
      return { ...phase, steps: [...phase.steps.slice(0, at), step, ...phase.steps.slice(at)] };
    });
    setOpen(rows => new Set(rows).add(phaseId));
    setFocus(step.id);
  };

  const save = async () => {
    const cleaned = draft.map(phase => ({
      ...phase, title: phase.title.trim(), description: (phase.description || '').trim(),
      steps: phase.steps.map(step => ({ ...step, title: step.title.trim() })).filter(step => step.title),
    }));
    const untitled = new Set(cleaned.filter(phase => !phase.title).map(phase => phase.id));
    setMissing(untitled);
    if (untitled.size) { setOpen(rows => new Set([...rows, ...untitled])); setError('عنوان همهٔ فازها را بنویسید.'); return; }
    if (mode === 'template' && !cleaned.some(phase => phase.steps.length)) { setError('دست‌کم یک قدم بنویسید تا نقشهٔ راه تیم ذخیره شود.'); return; }
    setSaving(true); setError('');
    try { await onSave(cleaned, { asTemplate }); setAsTemplate(false); }
    catch { setError('ذخیرهٔ نقشهٔ راه انجام نشد؛ دوباره تلاش کنید.'); }
    finally { setSaving(false); }
  };
  const cancel = () => {
    if (dirty && !window.confirm('تغییرات ذخیره‌نشده کنار گذاشته شود؟')) return;
    onClose();
  };

  return (
    <div className="space-y-3" data-tour="roadmap-list-editor">
      <div className="flex items-start justify-between gap-2 rounded-2xl border border-blue-200/80 dark:border-blue-500/30 bg-blue-50/60 dark:bg-blue-500/5 px-4 py-3">
        <div className="min-w-0">
          <p className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5"><i className="w-2 h-2 rounded-full shrink-0" style={{ background: color }} />{`ویرایش نقشهٔ راه ${teamName}`}</p>
          <p className="text-[11px] leading-5 text-slate-500 dark:text-slate-400">
            {mode === 'template'
              ? 'این الگوی تیم است؛ پروژه‌هایی که بعد از این نقشهٔ راه این تیم را فعال کنند از همین نسخه شروع می‌کنند.'
              : 'عنوان، توضیح و قدم‌های هر فاز را بنویسید، ترتیبشان را عوض کنید یا فاز و قدم تازه بسازید. تیک‌های انجام‌شده با ویرایش از بین نمی‌روند.'}
          </p>
        </div>
        <button type="button" className={iconButton} onClick={cancel} aria-label="بستن ویرایش" title="بستن"><X size={16} /></button>
      </div>

      <ol className="space-y-2.5">
        {draft.map((phase, index) => {
          const expanded = open.has(phase.id);
          const done = phase.steps.filter(step => step.completed).length;
          return (
            <li key={phase.id} className={`rounded-2xl border bg-white dark:bg-slate-900/40 transition-colors ${missing.has(phase.id) && !phase.title.trim() ? 'border-rose-300 dark:border-rose-500/50' : 'border-slate-200 dark:border-slate-800'}`}>
              <div className="flex flex-wrap items-center gap-2 p-2.5 sm:p-3">
                <span className="shrink-0 inline-flex items-center justify-center min-w-12 h-8 px-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-black text-slate-600 dark:text-slate-300">{`فاز ${fa(index + 1)}`}</span>
                <input data-roadmap-input={phase.id} aria-label={`عنوان فاز ${fa(index + 1)}`} value={phase.title} maxLength={ROADMAP_LIMITS.title} placeholder="عنوان فاز، مثلاً طراحی و پیاده‌سازی"
                  onChange={event => setPhase(phase.id, row => ({ ...row, title: event.target.value }))}
                  onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addStep(phase.id); } }}
                  className={`${field} h-9 flex-1 min-w-40 font-bold`} />
                <span className="hidden sm:inline shrink-0 text-[10.5px] font-bold text-slate-400">{`${fa(done)}/${fa(phase.steps.length)} قدم`}</span>
                <div className="flex items-center shrink-0 ms-auto">
                  <button type="button" className={iconButton} onClick={() => setDraft(rows => swap(rows, index, -1))} disabled={index === 0} aria-label="فاز قبل‌تر" title="یک فاز قبل‌تر"><ArrowUp size={15} /></button>
                  <button type="button" className={iconButton} onClick={() => setDraft(rows => swap(rows, index, 1))} disabled={index === draft.length - 1} aria-label="فاز بعدتر" title="یک فاز بعدتر"><ArrowDown size={15} /></button>
                  <button type="button" className={`${iconButton} hover:!text-rose-600`} onClick={() => removePhase(phase)} aria-label="حذف فاز" title="حذف فاز"><Trash2 size={15} /></button>
                  <button type="button" className={iconButton} onClick={() => toggle(phase.id)} aria-expanded={expanded} aria-label={expanded ? 'بستن جزئیات فاز' : 'نمایش جزئیات فاز'} title={expanded ? 'بستن' : 'جزئیات و قدم‌ها'}>
                    <ChevronDown size={16} className={`transition-transform ${expanded ? 'rotate-180' : ''}`} />
                  </button>
                </div>
              </div>
              {expanded && (
                <div className="px-3 pb-3 sm:px-4 sm:pb-4 space-y-3 border-t border-slate-100 dark:border-slate-800 pt-3">
                  <textarea aria-label="توضیح فاز" value={phase.description || ''} maxLength={ROADMAP_LIMITS.description} rows={2} placeholder="این فاز چه چیزی را تحویل می‌دهد؟ (اختیاری)"
                    onChange={event => setPhase(phase.id, row => ({ ...row, description: event.target.value }))} className={`${field} py-2 leading-6 resize-none`} />
                  <div className="space-y-1.5">
                    {phase.steps.length === 0 && <p className="text-[11px] text-slate-400">این فاز هنوز قدمی ندارد.</p>}
                    {phase.steps.map((step, stepIndex) => (
                      <div key={step.id} className="flex items-center gap-1.5">
                        <span title={step.completed ? 'انجام شده' : 'انجام نشده'} className={`shrink-0 w-4 h-4 rounded-full border inline-flex items-center justify-center ${step.completed ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-slate-300 dark:border-slate-600'}`}>{step.completed && <Check size={10} strokeWidth={3} />}</span>
                        <input data-roadmap-input={step.id} aria-label="عنوان قدم" value={step.title} maxLength={ROADMAP_LIMITS.stepTitle} placeholder="عنوان قدم"
                          onChange={event => setStep(phase.id, step.id, { title: event.target.value })}
                          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addStep(phase.id, step.id); } }}
                          className={`${field} h-8 flex-1 min-w-0`} />
                        <button type="button" onClick={() => setStep(phase.id, step.id, { required: step.required === false })} title="ضروری یا اختیاری بودن قدم"
                          className={`shrink-0 h-8 px-2 rounded-lg text-[10px] font-bold border cursor-pointer ${step.required === false ? 'border-slate-200 dark:border-slate-700 text-slate-500' : 'border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300'}`}>
                          {step.required === false ? 'اختیاری' : 'ضروری'}
                        </button>
                        <button type="button" className={wideIconButton} onClick={() => setPhase(phase.id, row => ({ ...row, steps: swap(row.steps, stepIndex, -1) }))} disabled={stepIndex === 0} aria-label="قدم قبل‌تر" title="بالاتر"><ArrowUp size={14} /></button>
                        <button type="button" className={wideIconButton} onClick={() => setPhase(phase.id, row => ({ ...row, steps: swap(row.steps, stepIndex, 1) }))} disabled={stepIndex === phase.steps.length - 1} aria-label="قدم بعدتر" title="پایین‌تر"><ArrowDown size={14} /></button>
                        <button type="button" className={`${iconButton} hover:!text-rose-600`} onClick={() => setPhase(phase.id, row => ({ ...row, steps: row.steps.filter(item => item.id !== step.id) }))} aria-label="حذف قدم" title="حذف قدم"><Trash2 size={14} /></button>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => addStep(phase.id)} disabled={phase.steps.length >= ROADMAP_LIMITS.steps}
                      className="flex-1 min-w-40 h-9 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:border-blue-400 hover:text-blue-600 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40">
                      <Plus size={14} />افزودن قدم
                    </button>
                    <button type="button" onClick={() => addPhase(phase.id)} disabled={draft.length >= ROADMAP_LIMITS.phases} className={ghost}>
                      <Plus size={14} />فاز تازه بعد از این
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>

      <button type="button" onClick={() => addPhase()} disabled={draft.length >= ROADMAP_LIMITS.phases}
        className="w-full h-11 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50/40 dark:hover:bg-blue-500/5 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 transition-colors">
        <Plus size={15} />افزودن فاز به انتهای نقشهٔ راه
      </button>

      {((canSaveTemplate && mode === 'checklist') || onRemove) && (
        <div className="flex flex-wrap items-center gap-2 px-1">
          {canSaveTemplate && mode === 'checklist' && (
            <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300 cursor-pointer select-none">
              <input type="checkbox" checked={asTemplate} onChange={event => setAsTemplate(event.target.checked)} className="w-3.5 h-3.5 accent-blue-600" />
              <BookmarkPlus size={13} />الگوی تیم هم همین نسخه شود
            </label>
          )}
          {onRemove && <button type="button" className={`${ghost} ms-auto hover:!text-rose-600`} onClick={onRemove}><Trash2 size={14} />حذف از این پروژه</button>}
        </div>
      )}

      {/* Save stays in reach while a long roadmap is edited. */}
      <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0d121f]/95 backdrop-blur px-3 py-2.5 shadow-lg shadow-slate-900/5">
        <button type="button" className={solid} onClick={() => void save()} disabled={!dirty || saving}><Save size={14} />{saving ? 'در حال ذخیره…' : 'ذخیرهٔ نقشهٔ راه'}</button>
        <button type="button" className={ghost} onClick={cancel}>{dirty ? 'انصراف' : 'بستن'}</button>
        {error ? <span role="alert" className="text-[11px] font-bold text-rose-600">{error}</span>
          : dirty && <span className="text-[10.5px] font-bold text-amber-600 dark:text-amber-400">تغییرات ذخیره نشده‌اند</span>}
      </div>
    </div>
  );
};
