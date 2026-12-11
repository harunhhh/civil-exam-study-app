export type ReportCountState = {
  count: number | null;
  phase: 'loading' | 'ready' | 'error';
};

export const OPEN_WORKSPACE_REPORTS_EVENT =
  'sikenbenkyou:open-workspace-reports';

// Multiple refreshes share one request and queue at most one follow-up.
// Disposing prevents a late response from updating a different user/page.
export function createReportCountMonitor(
  load: (signal: AbortSignal) => Promise<number>,
  changed: (state: ReportCountState) => void,
) {
  let state: ReportCountState = { count: null, phase: 'loading' };
  let stopped = false;
  let queued = false;
  let pending: Promise<void> | null = null;
  let controller: AbortController | null = null;
  function publish(next: ReportCountState) {
    if (stopped) return;
    state = next;
    changed(state);
  }
  function refresh(): Promise<void> {
    if (stopped) return Promise.resolve();
    if (pending) {
      queued = true;
      return pending;
    }
    publish({ ...state, phase: 'loading' });
    pending = (async () => {
      do {
        queued = false;
        controller = new AbortController();
        const signal = controller.signal;
        try {
          const count = await Promise.resolve().then(() => {
            if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
            return load(signal);
          });
          if (!Number.isSafeInteger(count) || count < 0)
            throw new Error('Invalid report count');
          if (!queued) publish({ count, phase: 'ready' });
        } catch {
          if (!queued) publish({ ...state, phase: 'error' });
        } finally {
          controller = null;
        }
      } while (queued && !stopped);
    })().finally(() => {
      pending = null;
    });
    return pending;
  }
  return {
    refresh,
    stop() {
      stopped = true;
      queued = false;
      controller?.abort();
    },
  };
}
