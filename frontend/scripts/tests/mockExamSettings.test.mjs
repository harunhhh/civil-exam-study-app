import assert from 'node:assert/strict';
import { test } from 'node:test';
const { Response } = globalThis;
import { saveMockExam } from '../../src/api/mockExams.ts';

test('編集の更新日時と大問の出題順をそのまま送る', async () => {
  const previous = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push([url, init.method, JSON.parse(init.body)]);
    return Response.json({});
  };
  try {
    const draft = {
      title: '架空試験',
      grade: '2',
      time_limit_minutes: 90,
      question_ids: [9, 3],
      reviewer_user_id: 4,
      is_published: true,
      expected_updated_at: '2026-10-27T00:00:00Z',
    };
    await saveMockExam(draft, 7);
    assert.deepEqual(calls[0], ['/api/admin/mock-exams/7', 'PUT', draft]);
  } finally {
    globalThis.fetch = previous;
  }
});
