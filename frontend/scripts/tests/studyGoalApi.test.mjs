import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getStudyGoal, saveStudyGoal } from '../../src/api/studyGoal.ts';

test('reads and saves the authenticated user without sending another user ID', async (t) => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    requests.push({ path, ...options });
    return {
      ok: true,
      status: 200,
      json: async () => ({ goal: '今週は復習' }),
    };
  });
  assert.deepEqual(await getStudyGoal(), { goal: '今週は復習' });
  await saveStudyGoal('今週は復習');
  assert.equal(requests[0].path, '/api/me/study-goal');
  assert.equal(requests[1].method, 'PUT');
  assert.equal(requests[1].credentials, 'same-origin');
  assert.deepEqual(JSON.parse(requests[1].body), { goal: '今週は復習' });
});
test('clearing a goal is a real save and save errors are surfaced to preserve input', async (t) => {
  let body;
  t.mock.method(globalThis, 'fetch', async (_path, options) => {
    body = JSON.parse(options.body);
    return {
      ok: false,
      status: 503,
      json: async () => ({ detail: '保存できませんでした' }),
    };
  });
  await assert.rejects(saveStudyGoal(''), /保存できませんでした/);
  assert.deepEqual(body, { goal: '' });
});
