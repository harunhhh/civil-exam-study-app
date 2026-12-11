import assert from 'node:assert/strict';
import { test } from 'node:test';
import { production } from '../ast-test-helpers.mjs';

test('primary edits send the version originally loaded and preserve conflicts', async () => {
  const calls = [];
  const conflict = new Error('409 conflict');
  const update = production('api/firstExam.ts').fn('updateFirstExamQuestion', {
    api: async (path, options) => {
      calls.push([path, JSON.parse(options.body)]);
      throw conflict;
    },
  });
  const payload = { text: '入力内容' };
  await assert.rejects(
    update(1, payload, '2026-10-30T00:00:00'),
    (error) => error === conflict,
  );
  assert.deepEqual(calls, [
    [
      '/admin/first-exam-questions/1',
      {
        text: '入力内容',
        expected_updated_at: '2026-10-30T00:00:00',
      },
    ],
  ]);
  assert.deepEqual(payload, { text: '入力内容' });
  await assert.rejects(update(1, payload), /開き直してください/);
  assert.equal(calls.length, 1);
});
