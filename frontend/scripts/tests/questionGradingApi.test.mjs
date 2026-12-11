import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  getPublicMockExams,
  getMockAttempt,
} from '../../src/api/mockExamAttempts.ts';
import { sendQuestionFeedback } from '../../src/api/mockExamResults.ts';
const { Response } = globalThis;

test('期限切れ履歴は受験を新規作成せず、空の任意コメントでも問題別にまとめて送信できる', async () => {
  const previous = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push([
      url,
      init?.method ?? 'GET',
      init?.body ? JSON.parse(init.body) : null,
    ]);
    return Response.json({ items: [], sent_count: 1, updated_count: 1 });
  };
  try {
    await getPublicMockExams(false, true, true);
    await getMockAttempt('finished-attempt');
    const unit = {
      attempt_id: 'finished-attempt',
      unit_index: 0,
      comment: '',
      expected_reviewed_at: null,
      grades: [],
    };
    await sendQuestionFeedback(7, 2, [unit]);
    assert.equal(
      calls[0][0],
      '/api/mock-exams?assigned_only=true&include_expired=true',
    );
    assert.deepEqual(calls[1], [
      '/api/me/mock-exam-attempts/finished-attempt',
      'GET',
      null,
    ]);
    assert.deepEqual(calls[2], [
      '/api/admin/mock-exams/7/results/2/feedback',
      'POST',
      { items: [unit] },
    ]);
    assert(!calls.some(([url]) => url.endsWith('/attempts')));
  } finally {
    globalThis.fetch = previous;
  }
});
