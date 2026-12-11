import assert from 'node:assert/strict';
import { test } from 'node:test';
const { Response } = globalThis;
import {
  getPublicMockExams,
  startMockAttempt,
} from '../../src/api/mockExamAttempts.ts';

test('ホームの個人採点は配信分と区別して一覧と受験を取得する', async () => {
  const previous = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push([url, init?.body ? JSON.parse(init.body) : null]);
    return Response.json({ items: [] });
  };
  try {
    await getPublicMockExams(true);
    await startMockAttempt(7, 'morning', true);
    await getPublicMockExams();
    await startMockAttempt(7, 'morning');
    assert.deepEqual(calls, [
      ['/api/mock-exams?individual=true', null],
      [
        '/api/mock-exams/7/attempts',
        { section_key: 'morning', individual: true },
      ],
      ['/api/mock-exams', null],
      ['/api/mock-exams/7/attempts', { section_key: 'morning' }],
    ]);
  } finally {
    globalThis.fetch = previous;
  }
});
