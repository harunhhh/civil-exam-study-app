import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  getPublicMockExams,
  submitReviews,
} from '../../src/api/mockExamAttempts.ts';
const { Response } = globalThis;

test('採点の入力は1回の一括要求にまとめ、読み込み時の採点日時も送る', async () => {
  const previous = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push([url, init?.body ? JSON.parse(init.body) : null]);
    return Response.json({ sent_count: 2, items: [] });
  };
  try {
    const first = {
      answer_log_id: 3,
      experience_answer_id: null,
      mock_exam_id: 7,
      reviewed_at: null,
    };
    const second = {
      answer_log_id: null,
      experience_answer_id: 4,
      mock_exam_id: 7,
      reviewed_at: '2026-10-29T01:00:00Z',
    };
    await submitReviews([
      { item: first, correct: false, comment: '根拠を追記' },
      { item: second, correct: true, comment: '' },
    ]);
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], '/api/peer-reviews/batch');
    assert.equal(calls[0][1].reviews.length, 2);
    assert.equal(calls[0][1].reviews[0].is_correct, false);
    assert.equal(
      calls[0][1].reviews[1].expected_reviewed_at,
      second.reviewed_at,
    );
    assert(calls[0][1].reviews.every((row) => row.check_version === true));
    await getPublicMockExams(false, true);
    assert.equal(calls[1][0], '/api/mock-exams?assigned_only=true');
  } finally {
    globalThis.fetch = previous;
  }
});
