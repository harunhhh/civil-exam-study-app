import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getOpenReportCount } from '../../src/api/reports.ts';

test('uses the open-report total instead of the first page length', async (t) => {
  let request;
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    request = { path, options };
    return {
      ok: true,
      json: async () => ({ items: [{ report_id: 1 }], total: 125 }),
    };
  });
  assert.equal(await getOpenReportCount(), 125);
  assert.equal(
    request.path,
    '/api/admin/reports?status=open&page=1&per_page=1',
  );
  assert.equal(request.options.credentials, 'same-origin');
});
test('zero open reports remains a real zero', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({ items: [], total: 0 }),
  }));
  assert.equal(await getOpenReportCount(), 0);
});
test('failure is propagated instead of incorrectly displaying zero', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: false,
    status: 503,
    json: async () => ({ detail: '架空の取得失敗' }),
  }));
  await assert.rejects(getOpenReportCount(), /架空の取得失敗/);
});
