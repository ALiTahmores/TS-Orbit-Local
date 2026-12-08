import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, Compass, Loader2, X } from 'lucide-react';
import { useProject } from '../../context/ProjectContext';
import {
  TOUR_AUTOSTART_DELAY_MS, TOUR_SNOOZE_MS, TOUR_START_EVENT, placeTourCard, readTourMemory, shouldAutoStartTour, tourStepsFor, writeTourMemory, type Rect
} from '../../lib/productTour';
import { num } from '../ui/dashboard-kit';
import { isEnglish } from '../../lib/locale';

const MANAGER_ROLES = ['OWNER', 'ADMIN', 'MANAGER', 'PROJECT_MANAGER'];
const HOLE_PADDING = 6;

const isVisible = (element: Element) => { const box = element.getBoundingClientRect(); return box.width > 0 && box.height > 0; };
const findTarget = (selectors: string[]): HTMLElement | null => {
  for (const selector of selectors) {
    const match = Array.from(document.querySelectorAll<HTMLElement>(selector)).find(isVisible);
    if (match) return match;
  }
  return null;
};
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const sameRect = (a: Rect | null, b: Rect | null) => !!a && !!b && a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height;

/** A small drawing of the dashboard with one card lit up, shown on the tour's welcome card. */
const InviteArt: React.FC = () => (
  <div aria-hidden="true" className="relative h-28 rounded-xl bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-blue-500/10 dark:to-indigo-500/10 overflow-hidden p-3">
    <div className="flex gap-2 h-full">
      <div className="w-10 rounded-lg bg-white/90 dark:bg-slate-900/80 p-1.5 space-y-1.5">{[0, 1, 2, 3].map(index => <div key={index} className={`h-1.5 rounded-full ${index === 0 ? 'bg-blue-500' : 'bg-slate-200 dark:bg-slate-700'}`} />)}</div>
      <div className="flex-1 space-y-2">
        <div className="grid grid-cols-3 gap-1.5">
          {[0, 1, 2].map(index => (
            <div key={index} className={`h-8 rounded-lg p-1.5 ${index === 1 ? 'bg-white dark:bg-slate-900 ring-2 ring-blue-500 shadow-[0_0_0_9999px_rgba(15,23,42,0.28)] relative z-10' : 'bg-white/90 dark:bg-slate-900/80'}`}>
              <div className={`h-1.5 w-2/3 rounded-full ${index === 1 ? 'bg-blue-500' : 'bg-slate-200 dark:bg-slate-700'}`} />
              <div className="mt-1.5 h-2 w-1/3 rounded-full bg-slate-300 dark:bg-slate-600" />
            </div>
          ))}
        </div>
        <div className="h-12 rounded-lg bg-white/90 dark:bg-slate-900/80 flex items-end gap-1 p-1.5">{[30, 55, 40, 70, 50, 85, 65].map((height, index) => <span key={index} className="flex-1 rounded-t bg-blue-200 dark:bg-blue-500/30" style={{ height: `${height}%` }} />)}</div>
      </div>
    </div>
    <span className="absolute z-20 top-11 start-[52%] w-6 h-6 rounded-full bg-blue-600 text-white inline-flex items-center justify-center shadow-lg"><Compass size={13} /></span>
  </div>
);

/**
 * The guided tour: a spotlight that walks through the dashboard, then has the user
 * create a practice project and task. On a first visit it starts by itself after a few seconds.
 */
export const ProductTour: React.FC = () => {
  const { projects, tasks, currentUser, userRole, isLoaded, activeTab, activeSubTab, setActiveTab, setActiveSubTab, isNewProjectModalOpen } = useProject();
  const userId = currentUser?.id ? String(currentUser.id) : '';
  const canManage = MANAGER_ROLES.includes(String(userRole || '').toUpperCase());
  const steps = useMemo(() => tourStepsFor(canManage), [canManage]);

  const [active, setActive] = useState(false);
  const [index, setIndex] = useState(0);
  const [waiting, setWaiting] = useState(false);
  const [searching, setSearching] = useState(false);
  const [rect, setRect] = useState<Rect | null>(null);
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight });
  const [cardSize, setCardSize] = useState({ width: 360, height: 220 });
  const targetRef = useRef<HTMLElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const baseline = useRef({ projects: 0, tasks: 0 });
  const direction = useRef<1 | -1>(1);
  const counts = useRef({ projects: projects.length, tasks: tasks.length });
  counts.current = { projects: projects.length, tasks: tasks.length };
  const route = useRef({ tab: activeTab, sub: activeSubTab });
  route.current = { tab: activeTab, sub: activeSubTab };

  const step = active ? steps[index] : undefined;
  const dir = isEnglish() ? 'ltr' : 'rtl';

  const finish = useCallback((status: 'done' | 'dismissed') => {
    setActive(false); setWaiting(false); setRect(null); targetRef.current = null;
    if (userId) writeTourMemory(userId, { status });
  }, [userId]);

  const move = useCallback((by: 1 | -1) => { direction.current = by; setIndex(current => Math.max(0, current + by)); }, []);

  // Started from the header button or the empty-dashboard box.
  useEffect(() => {
    const start = () => { direction.current = 1; setIndex(0); setWaiting(false); setActive(true); };
    window.addEventListener(TOUR_START_EVENT, start);
    return () => window.removeEventListener(TOUR_START_EVENT, start);
  }, []);

  // A first visit starts the tour by itself once the dashboard has settled for a few
  // seconds, unless the tour was finished, declined or put off, or a form is open.
  useEffect(() => {
    if (!userId || !isLoaded || active || activeTab !== 'dashboard' || isNewProjectModalOpen) return;
    if (!shouldAutoStartTour(readTourMemory(userId), Date.now())) return;
    const timer = window.setTimeout(() => { direction.current = 1; setIndex(0); setWaiting(false); setActive(true); }, TOUR_AUTOSTART_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [userId, isLoaded, active, activeTab, isNewProjectModalOpen]);

  // Entering a step: open its page, then wait for its element to appear.
  useEffect(() => {
    if (!active) return;
    if (index >= steps.length) { finish('done'); return; }
    const current = steps[index];
    setWaiting(false); setRect(null); targetRef.current = null;
    if (current.needsProject && counts.current.projects === 0) { move(direction.current); return; }
    baseline.current = { ...counts.current };
    if (current.route && (route.current.tab !== current.route[0] || route.current.sub !== current.route[1])) {
      setActiveTab(current.route[0]); setActiveSubTab(current.route[1]);
    }
    if (!current.targets) { setSearching(false); return; }
    setSearching(true);
    let tries = 0;
    let timer = 0;
    const look = () => {
      const element = findTarget(current.targets || []);
      if (element) {
        targetRef.current = element;
        // Tall areas are scrolled to their top so their heading stays in view.
        const tall = element.getBoundingClientRect().height > window.innerHeight * 0.7;
        element.scrollIntoView({ block: tall ? 'start' : 'center', inline: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
        setSearching(false);
        return;
      }
      if (++tries > 20) {
        setSearching(false);
        if (current.optional) move(direction.current);
        return;
      }
      timer = window.setTimeout(look, 150);
    };
    timer = window.setTimeout(look, 80);
    return () => window.clearTimeout(timer);
  }, [active, index, steps, finish, move, setActiveTab, setActiveSubTab]);

  // Follow the highlighted element as the page scrolls, resizes or re-renders.
  useEffect(() => {
    if (!active || waiting) return;
    const measure = () => {
      setViewport(previous => (previous.width === window.innerWidth && previous.height === window.innerHeight ? previous : { width: window.innerWidth, height: window.innerHeight }));
      let element = targetRef.current;
      if (element && !element.isConnected && step?.targets) { element = findTarget(step.targets); targetRef.current = element; }
      if (!element) { setRect(previous => (previous ? null : previous)); return; }
      const box = element.getBoundingClientRect();
      const next = { top: Math.round(box.top), left: Math.round(box.left), width: Math.round(box.width), height: Math.round(box.height) };
      setRect(previous => (sameRect(previous, next) ? previous : next));
    };
    measure();
    const timer = window.setInterval(measure, 120);
    return () => window.clearInterval(timer);
  }, [active, waiting, step]);

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const size = { width: card.offsetWidth, height: card.offsetHeight };
    setCardSize(previous => (previous.width === size.width && previous.height === size.height ? previous : size));
  });

  useEffect(() => { if (active && !waiting && !searching) cardRef.current?.focus({ preventScroll: true }); }, [active, waiting, searching, index]);

  // A practice project or task was created: carry on.
  useEffect(() => {
    if (!step?.waitFor) return;
    const grew = step.waitFor === 'project' ? projects.length > baseline.current.projects : tasks.length > baseline.current.tasks;
    if (grew) move(1);
  }, [projects.length, tasks.length, step, move]);

  // The project form was closed without saving: show the step again.
  const modalWasOpen = useRef(false);
  useEffect(() => {
    if (isNewProjectModalOpen) { modalWasOpen.current = true; return; }
    if (!modalWasOpen.current) return;
    modalWasOpen.current = false;
    if (step?.waitFor !== 'project' || !waiting) return;
    const timer = window.setTimeout(() => { if (counts.current.projects <= baseline.current.projects) setWaiting(false); }, 600);
    return () => window.clearTimeout(timer);
  }, [isNewProjectModalOpen, step, waiting]);

  // Clicking the real button inside the spotlight counts as taking the step.
  useEffect(() => {
    if (!active || waiting || !step?.waitFor) return;
    const onClick = (event: MouseEvent) => { if (targetRef.current?.contains(event.target as Node)) setWaiting(true); };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [active, waiting, step]);

  useEffect(() => {
    if (!active || waiting) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') finish('dismissed'); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, waiting, finish]);

  const act = () => { setWaiting(true); targetRef.current?.click(); };
  // "Later" puts the tour off for a day; closing it ends it for good (the compass button still opens it).
  const later = () => { setActive(false); setWaiting(false); setRect(null); targetRef.current = null; if (userId) writeTourMemory(userId, { snoozeUntil: Date.now() + TOUR_SNOOZE_MS }); };

  if (!active || !step) return null;

  if (waiting) {
    return createPortal(
      <div role="status" dir={dir} className="fixed z-[1000] top-4 left-1/2 -translate-x-1/2 max-w-[calc(100vw-24px)] w-max rounded-2xl bg-slate-900 text-white shadow-2xl ps-4 pe-2 py-2 flex items-center gap-3 font-vazirmatn">
        <Loader2 size={15} className="animate-spin shrink-0 text-blue-300" />
        <span className="text-xs leading-5">{step.waitingText}</span>
        <button type="button" onClick={() => setWaiting(false)} className="shrink-0 h-8 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold cursor-pointer">بازگشت به راهنما</button>
        <button type="button" onClick={() => finish('dismissed')} aria-label="بستن راهنما" title="بستن راهنما" className="shrink-0 w-8 h-8 rounded-lg hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"><X size={15} /></button>
      </div>,
      document.body,
    );
  }

  const hole = rect && !searching ? {
    top: Math.max(0, rect.top - HOLE_PADDING), left: Math.max(0, rect.left - HOLE_PADDING),
    width: Math.min(viewport.width, rect.width + HOLE_PADDING * 2), height: Math.min(viewport.height, rect.height + HOLE_PADDING * 2),
  } : null;
  const cardWidth = Math.min(360, viewport.width - 24);
  const position = placeTourCard(hole, { width: cardWidth, height: cardSize.height }, viewport);
  const isLast = index === steps.length - 1;
  const transition = reducedMotion() ? undefined : 'top 250ms ease, left 250ms ease, width 250ms ease, height 250ms ease';
  const block = 'fixed z-[1000] pointer-events-auto';

  return createPortal(
    <div className="font-vazirmatn" dir={dir}>
      {hole ? (
        <>
          <div aria-hidden="true" className="fixed z-[1000] pointer-events-none rounded-2xl ring-2 ring-blue-500 shadow-[0_0_0_9999px_rgba(2,6,23,0.55)]" style={{ ...hole, transition }} />
          {/* Clicks outside the spotlight are caught; inside it only when the step asks the user to press the button. */}
          <div className={block} style={{ top: 0, left: 0, right: 0, height: hole.top }} />
          <div className={block} style={{ top: hole.top + hole.height, left: 0, right: 0, bottom: 0 }} />
          <div className={block} style={{ top: hole.top, left: 0, width: hole.left, height: hole.height }} />
          <div className={block} style={{ top: hole.top, left: hole.left + hole.width, right: 0, height: hole.height }} />
          {!step.waitFor && <div className={block} style={hole} />}
        </>
      ) : <div aria-hidden="true" className="fixed inset-0 z-[1000] bg-slate-950/55" />}

      <div ref={cardRef} role="dialog" aria-modal="true" aria-labelledby="tour-step-title" aria-describedby="tour-step-text" tabIndex={-1}
        className="fixed z-[1001] rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111322] shadow-2xl p-4 text-start outline-none"
        style={{ top: position.top, left: position.left, width: cardWidth, transition: reducedMotion() ? undefined : 'top 250ms ease, left 250ms ease' }}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-blue-600 dark:text-blue-400">{`قدم ${num(index + 1)} از ${num(steps.length)}`}</span>
          <button type="button" onClick={() => finish('dismissed')} aria-label="بستن راهنما" title="بستن راهنما" className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center cursor-pointer"><X size={15} /></button>
        </div>
        <div className="mt-2 h-1 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"><div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${((index + 1) / steps.length) * 100}%` }} /></div>
        {index === 0 && <div className="mt-3"><InviteArt /></div>}
        <h2 id="tour-step-title" className="mt-3 text-sm font-black text-slate-900 dark:text-white">{step.title}</h2>
        <p id="tour-step-text" className="mt-1.5 text-xs leading-6 text-slate-600 dark:text-slate-300">{searching ? 'در حال باز کردن این بخش…' : step.body}</p>
        <div className="mt-4 flex items-center gap-2">
          {index === 0 && (
            <button type="button" onClick={later} className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">بعداً</button>
          )}
          {index > 0 && (
            <button type="button" onClick={() => move(-1)} className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"><ArrowRight size={14} className="ltr:rotate-180" />قبلی</button>
          )}
          {step.waitFor && hole ? (
            <>
              <button type="button" onClick={act} className="h-9 px-4 rounded-xl bg-[#155DFC] hover:bg-[#0E50D6] text-white text-xs font-bold cursor-pointer">{step.actionLabel}</button>
              <button type="button" onClick={() => move(1)} className="ms-auto text-[11px] font-bold text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:underline cursor-pointer">رد شدن از این قدم</button>
            </>
          ) : (
            <button type="button" onClick={() => (isLast ? finish('done') : move(1))} disabled={searching}
              className="ms-auto h-9 px-4 rounded-xl bg-[#155DFC] hover:bg-[#0E50D6] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50">
              {isLast ? 'پایان' : index === 0 ? 'شروع' : 'بعدی'}{!isLast && <ArrowLeft size={14} className="ltr:rotate-180" />}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default ProductTour;
