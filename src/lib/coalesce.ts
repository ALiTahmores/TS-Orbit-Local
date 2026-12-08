/**
 * Turns change notifications into refreshes. Notifications that arrive within
 * `delayMs` of each other share one refresh, and any that arrive while a refresh
 * is running schedule exactly one more after it, so the final state is always
 * fetched. A burst of N server events therefore costs about two requests
 * instead of N. The task reports its own failures; a failure never stops later
 * refreshes.
 */
export function coalescedRefresh(task: () => Promise<unknown>, delayMs = 100) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running = false, pending = false, stopped = false;
  const schedule = (): void => {
    if (stopped) return;
    if (running) { pending = true; return; }
    if (!timer) timer = setTimeout(run, delayMs);
  };
  const run = async (): Promise<void> => {
    timer = null; running = true; pending = false;
    try { await task(); } catch { /* reported by the task itself */ } finally {
      running = false;
      if (pending) schedule();
    }
  };
  return {
    request: schedule,
    cancel(): void { stopped = true; pending = false; if (timer) clearTimeout(timer); timer = null; },
  };
}
