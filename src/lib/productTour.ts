/**
 * The guided tour of the dashboard: its steps, when it starts by itself,
 * and what the browser remembers about it. Kept free of React so it can be tested.
 */

export type TourWait = 'project' | 'task';

export interface TourStep {
  id: string;
  title: string;
  body: string;
  /** Selectors tried in order; the first visible element is highlighted. None means a centred card. */
  targets?: string[];
  /** The page the step lives on, as [tab, subTab]. */
  route?: [string, string];
  /** Skip the step quietly when its element is not on the page (for example an empty dashboard). */
  optional?: boolean;
  /** Skipped while the workspace has no project, since the dashboard shows only the start box then. */
  needsProject?: boolean;
  /** Only shown to people who can create projects. */
  managerOnly?: boolean;
  /** The step waits for the user to create something before moving on. */
  waitFor?: TourWait;
  actionLabel?: string;
  waitingText?: string;
}

export interface TourMemory { status?: 'done' | 'dismissed'; snoozeUntil?: number }

/** A first visit gets a few seconds to settle on the dashboard before the tour starts by itself. */
export const TOUR_AUTOSTART_DELAY_MS = 4000;
export const TOUR_SNOOZE_MS = 24 * 60 * 60 * 1000;
export const TOUR_START_EVENT = 'orbit:start-tour';

const dashboard: [string, string] = ['dashboard', 'overview'];

export const TOUR_STEPS: TourStep[] = [
  { id: 'welcome', route: dashboard, title: 'به TS Orbit خوش آمدید',
    body: 'در چند قدم کوتاه بخش‌های مهم برنامه را می‌بینید و با ساخت یک پروژه و یک وظیفهٔ آزمایشی، روند کار را از نزدیک امتحان می‌کنید.' },
  { id: 'sidebar', route: dashboard, targets: ['[data-tour="sidebar"]', '[data-tour="sidebar-mobile"]'], title: 'منوی اصلی',
    body: 'همهٔ بخش‌ها از اینجا در دسترس است: داشبورد، گزارش‌ها، پروژه‌ها، وظایف، تیم و گفتگو.' },
  { id: 'search', route: dashboard, targets: ['[data-tour="search"]'], optional: true, title: 'جستجوی سریع',
    body: 'نام هر پروژه یا وظیفه را بنویسید تا بدون گشتن در منوها به آن برسید.' },
  { id: 'header', route: dashboard, targets: ['[data-tour="header-actions"]'], optional: true, title: 'اعلان‌ها، گفتگو و راهنما',
    body: 'سپرده شدن کار، نزدیک شدن سررسید و پیام‌های تیم اینجا خبر داده می‌شود. این راهنما را هم هر وقت خواستید از دکمهٔ قطب‌نما دوباره ببینید.' },
  { id: 'kpis', route: dashboard, targets: ['[data-tour="kpis"]'], optional: true, needsProject: true, title: 'خلاصهٔ وضعیت',
    body: 'پروژه‌های فعال، کارهای باز، عقب‌افتاده‌ها و کارهای تکمیل‌شده. روی هر کارت بزنید تا جزئیاتش باز شود.' },
  { id: 'analytics', route: dashboard, targets: ['[data-tour="analytics"]'], optional: true, needsProject: true, title: 'روند پیشرفت',
    body: 'پیشرفت کل پروژه‌ها و روند تکمیل وظایف در بازهٔ انتخابی. با بستن کارها این نمودارها پر می‌شوند.' },
  { id: 'my-work', route: dashboard, targets: ['[data-tour="my-work"]'], optional: true, needsProject: true, title: 'کارهای من و سلامت پروژه‌ها',
    body: 'کارهای عقب‌افتاده و امروز شما، و پروژه‌هایی که در معرض خطرند، کنار هم دیده می‌شوند.' },
  { id: 'new-project', route: dashboard, targets: ['[data-tour="new-project"]'], managerOnly: true, waitFor: 'project',
    title: 'یک پروژهٔ آزمایشی بسازید', actionLabel: 'ساخت پروژهٔ آزمایشی',
    body: 'روی «پروژهٔ جدید» بزنید و یک پروژهٔ آزمایشی بسازید. اگر تیم مسئول را انتخاب کنید، نقشهٔ راه آماده‌اش هم خودکار روی پروژه فعال می‌شود.',
    waitingText: 'فرم پروژه را پر کنید و ثبت کنید؛ راهنما بعد از ساخت پروژه ادامه می‌دهد.' },
  { id: 'new-task', route: ['tasks', 'kanban_board'], targets: ['#btn_create_task_top'], waitFor: 'task',
    title: 'اولین وظیفه را ثبت کنید', actionLabel: 'ثبت وظیفهٔ آزمایشی',
    body: 'این برد کانبان وظایف است. روی «ثبت وظیفه جدید» بزنید، عنوانی بنویسید و مسئول و سررسید را مشخص کنید.',
    waitingText: 'وظیفه را ثبت کنید؛ راهنما بعد از ثبت ادامه می‌دهد.' },
  { id: 'board', route: ['tasks', 'kanban_board'], targets: ['[data-tour="task-board"]'], optional: true, title: 'وظیفهٔ شما روی برد است',
    body: 'با کشیدن کارت بین ستون‌ها وضعیتش عوض می‌شود و داشبورد و گزارش‌ها هم‌زمان به‌روز می‌شوند.' },
  { id: 'roadmap', route: ['dept_tech', 'roadmap'], targets: ['[data-tour="roadmap-overview"]', '[data-tour="roadmap"]'], optional: true, title: 'نقشهٔ پیشرفت پروژه',
    body: 'فازهای هر تیم و کارهای انجام‌شده، در حال انجام و باقی‌مانده اینجا دیده می‌شود. مدیران کارت فازها را جابه‌جا و ویرایش می‌کنند و با تیک زدن قدم‌ها پیشرفت ثبت می‌شود.' },
  { id: 'finish', route: dashboard, title: 'آماده‌اید!',
    body: 'با بخش‌های اصلی آشنا شدید. هر وقت خواستید، این راهنما را از دکمهٔ قطب‌نما در نوار بالا دوباره ببینید.' },
];

/** The steps a given person sees: creating a project is left out for those who cannot create one. */
export function tourStepsFor(canManage: boolean): TourStep[] {
  return TOUR_STEPS.filter(step => canManage || !step.managerOnly);
}

/** Start by itself unless the tour was finished, turned down for good, or put off until later. */
export function shouldAutoStartTour(memory: TourMemory, now: number): boolean {
  if (memory.status) return false;
  return !(memory.snoozeUntil && memory.snoozeUntil > now);
}

/**
 * Kept outside the "orbit_" prefix on purpose: those keys hold workspace data and are
 * wiped on every load and workspace switch, which would restart the tour each time.
 */
export const tourMemoryKey = (userId: string) => `tsorbit-tour:${userId}`;

export function readTourMemory(userId: string): TourMemory {
  try {
    const parsed = JSON.parse(localStorage.getItem(tourMemoryKey(userId)) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}

export function writeTourMemory(userId: string, memory: TourMemory): void {
  try { localStorage.setItem(tourMemoryKey(userId), JSON.stringify(memory)); } catch { /* storage unavailable */ }
}

export function startProductTour(): void {
  window.dispatchEvent(new CustomEvent(TOUR_START_EVENT));
}

export interface Rect { top: number; left: number; width: number; height: number }

/**
 * Where the step card goes: under the highlighted element, else above it, else beside it,
 * else over the bottom of the screen. Always kept inside the viewport.
 */
export function placeTourCard(target: Rect | null, card: { width: number; height: number }, viewport: { width: number; height: number }, gap = 14, margin = 12): { top: number; left: number } {
  const clampLeft = (left: number) => Math.min(Math.max(left, margin), Math.max(margin, viewport.width - card.width - margin));
  const clampTop = (top: number) => Math.min(Math.max(top, margin), Math.max(margin, viewport.height - card.height - margin));
  if (!target) return { top: clampTop((viewport.height - card.height) / 2), left: clampLeft((viewport.width - card.width) / 2) };
  const centreLeft = clampLeft(target.left + target.width / 2 - card.width / 2);
  const below = target.top + target.height + gap;
  if (below + card.height + margin <= viewport.height) return { top: below, left: centreLeft };
  const above = target.top - gap - card.height;
  if (above >= margin) return { top: above, left: centreLeft };
  const besideTop = clampTop(target.top + target.height / 2 - card.height / 2);
  const leftOf = target.left - gap - card.width;
  if (leftOf >= margin) return { top: besideTop, left: leftOf };
  const rightOf = target.left + target.width + gap;
  if (rightOf + card.width + margin <= viewport.width) return { top: besideTop, left: rightOf };
  return { top: clampTop(viewport.height - card.height - margin), left: clampLeft((viewport.width - card.width) / 2) };
}
