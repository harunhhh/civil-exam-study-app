import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath, URL } from 'node:url';
import { setImmediate } from 'node:timers';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { createReportCountMonitor } from '../../src/components/adminReportMonitor.ts';

const server = await createServer({
  root: fileURLToPath(new URL('../../', import.meta.url)),
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: 'custom',
});
after(() => server.close());
const { ReportCountView } = await server.ssrLoadModule(
  '/src/components/AdminReportNotice.tsx',
);
const { default: LearnerHeader } = await server.ssrLoadModule(
  '/src/components/LearnerHeader.tsx',
);
const { PreviewAccessContext } = await server.ssrLoadModule(
  '/src/components/PreviewAccessContext.ts',
);
const { resolveReport } = await server.ssrLoadModule('/src/api/questions.ts');
const { sendReport, REPORTS_CHANGED_EVENT } = await server.ssrLoadModule(
  '/src/api/reports.ts',
);

function renderState(state) {
  return renderToStaticMarkup(
    createElement(ReportCountView, { state, onRefresh() {} }),
  );
}

test('report totals remain visible, including zero and totals above one page', () => {
  for (const count of [0, 125]) {
    const html = renderState({ count, phase: 'ready' });
    assert.ok(html.includes(`未対応の修正報告：${count}件`));
    assert.equal(html.includes('has-open-reports'), count > 0);
    assert.match(html, /role="status"/);
    assert.match(html, /aria-live="polite"/);
  }
});

test('unknown and failed counts are not presented as zero or as a stale total', () => {
  const loading = renderState({ count: null, phase: 'loading' });
  assert.match(loading, /確認中/);
  assert.doesNotMatch(loading, /0件/);
  assert.match(loading, /disabled/);
  const failed = renderState({ count: 8, phase: 'error' });
  assert.match(failed, /取得できませんでした/);
  assert.match(failed, /再試行/);
  assert.doesNotMatch(failed, /8件|0件|has-open-reports|disabled/);
});

test('the common header shows the notice only for a real authenticated administrator', () => {
  for (const [isAdmin, role, real, expected] of [
    [true, 'admin', true, true],
    [false, 'learner', true, false],
    [true, 'admin', false, false],
    [true, 'learner', true, false],
  ]) {
    const html = renderToStaticMarkup(
      createElement(
        PreviewAccessContext.Provider,
        {
          value: {
            isAdmin,
            currentUser: real
              ? { id: 1, email: 'fictional@example.com', role }
              : null,
            onAdmin() {},
          },
        },
        createElement(LearnerHeader, {
          activePage: 'admin',
          onHome() {},
          onMyPage() {},
          onExit() {},
        }),
      ),
    );
    assert.equal(html.includes('修正報告を確認中'), expected);
  }
});

test('a request failure permits retry and does not replace the last known count with zero', async () => {
  const states = [];
  let attempts = 0;
  const monitor = createReportCountMonitor(
    async () => {
      attempts++;
      if (attempts === 2) throw new Error('simulated network failure');
      return attempts === 1 ? 7 : 0;
    },
    (state) => states.push(state),
  );
  await monitor.refresh();
  assert.deepEqual(states.at(-1), { count: 7, phase: 'ready' });
  await monitor.refresh();
  assert.deepEqual(states.at(-1), { count: 7, phase: 'error' });
  await monitor.refresh();
  assert.deepEqual(states.at(-1), { count: 0, phase: 'ready' });
  monitor.stop();
});

test('a change during an in-flight count queues one follow-up and hides the superseded result', async () => {
  const waiting = [];
  const states = [];
  const monitor = createReportCountMonitor(
    () => new Promise((resolve) => waiting.push(resolve)),
    (state) => states.push(state),
  );
  const first = monitor.refresh();
  await new Promise(setImmediate);
  assert.equal(waiting.length, 1);
  assert.equal(monitor.refresh(), first);
  assert.equal(monitor.refresh(), first);
  waiting[0](12);
  await new Promise(setImmediate);
  assert.equal(waiting.length, 2);
  waiting[1](11);
  await first;
  assert.deepEqual(
    states.filter((state) => state.phase === 'ready'),
    [{ count: 11, phase: 'ready' }],
  );
  monitor.stop();
});

test('stopping for navigation or user change ignores late responses and prevents new requests', async () => {
  let complete;
  let calls = 0;
  const states = [];
  const monitor = createReportCountMonitor(
    () => {
      calls++;
      return new Promise((resolve) => {
        complete = resolve;
      });
    },
    (state) => states.push(state),
  );
  const request = monitor.refresh();
  await new Promise(setImmediate);
  monitor.stop();
  const before = states.length;
  complete(42);
  await request;
  await monitor.refresh();
  assert.equal(states.length, before);
  assert.equal(calls, 1);
});

test('invalid totals show an error rather than a misleading count', async () => {
  for (const count of [-1, NaN, 1.5, Infinity]) {
    const states = [];
    const monitor = createReportCountMonitor(
      async () => count,
      (state) => states.push(state),
    );
    await monitor.refresh();
    assert.deepEqual(states.at(-1), { count: null, phase: 'error' });
    monitor.stop();
  }
});

test('stopping aborts a pending request and prevents a request that has not started', async () => {
  let signal;
  const states = [];
  const monitor = createReportCountMonitor(
    (requestSignal) => {
      signal = requestSignal;
      return new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(new Error('aborted')));
      });
    },
    (state) => states.push(state),
  );
  const request = monitor.refresh();
  await new Promise(setImmediate);
  monitor.stop();
  assert.equal(signal.aborted, true);
  await request;
  assert.equal(states.filter((state) => state.phase === 'error').length, 0);
  let calls = 0;
  const cancelled = createReportCountMonitor(
    async () => {
      calls++;
      return 0;
    },
    () => {},
  );
  const notStarted = cancelled.refresh();
  cancelled.stop();
  await notStarted;
  assert.equal(calls, 0);
});

test('only a successful report creation or resolution announces that counts changed', async () => {
  const oldFetch = globalThis.fetch;
  const oldWindow = globalThis.window;
  const target = new globalThis.EventTarget();
  globalThis.window = target;
  let notifications = 0;
  target.addEventListener(REPORTS_CHANGED_EVENT, () => notifications++);
  const requests = [];
  try {
    globalThis.fetch = async (url, options) => {
      requests.push({ url, options });
      return new globalThis.Response(JSON.stringify({ report_id: 6 }), {
        status: 200,
      });
    };
    await sendReport({
      questionId: 5,
      blankId: null,
      categories: ['本文'],
      detail: '架空の報告',
    });
    assert.equal(notifications, 1);
    assert.equal(requests[0].url, '/api/reports');
    await resolveReport(6);
    assert.equal(notifications, 2);
    assert.equal(requests[1].url, '/api/admin/reports/6');
    assert.equal(requests[1].options.method, 'PATCH');
    globalThis.fetch = async () =>
      new globalThis.Response(
        JSON.stringify({ detail: 'simulated conflict' }),
        {
          status: 409,
        },
      );
    await assert.rejects(resolveReport(6));
    await assert.rejects(
      sendReport({
        questionId: 5,
        blankId: null,
        categories: [],
        detail: '架空',
      }),
    );
    assert.equal(notifications, 2);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldWindow === undefined) delete globalThis.window;
    else globalThis.window = oldWindow;
  }
});
