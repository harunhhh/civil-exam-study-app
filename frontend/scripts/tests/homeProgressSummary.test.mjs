import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getMyProgressSummary } from '../../src/api/progress.ts';

test('reads authenticated aggregate data once without loading every answer or sending a user ID', async (t) => {
  const requests = [];
  const summary = {
    question_count: 2,
    answered_count: 100,
    correct_count: 73,
    accuracy: 73,
  };
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    requests.push({ path, options });
    return { ok: true, json: async () => summary };
  });
  assert.deepEqual(await getMyProgressSummary(), summary);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].path, '/api/me/progress');
  assert.equal(requests[0].options.credentials, 'same-origin');
  assert.equal(requests[0].options.body, undefined);
});
test('empty progress is preserved and a connection failure is not converted into empty progress', async (t) => {
  const summary = {
    question_count: 0,
    answered_count: 0,
    correct_count: 0,
    accuracy: 0,
  };
  const mock = t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => summary,
  }));
  assert.deepEqual(await getMyProgressSummary(), summary);
  mock.mock.mockImplementation(async () => ({
    ok: false,
    status: 503,
    json: async () => ({ detail: '架空の取得失敗' }),
  }));
  await assert.rejects(getMyProgressSummary(), /架空の取得失敗/);
});
