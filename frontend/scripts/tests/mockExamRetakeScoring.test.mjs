import assert from 'node:assert/strict';
import { test } from 'node:test';
const { Response } = globalThis;
import {
  startMockAttempt,
  submitMockSelfAssessment,
} from '../../src/api/mockExamAttempts.ts';

test('startMockAttempt は retake フラグを正しく送信する', async () => {
  const previous = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push([url, init?.method, init?.body ? JSON.parse(init.body) : null]);
    return Response.json({ attempt_id: 'att-1' });
  };
  try {
    await startMockAttempt(10, 'main', true, true);
    assert.deepEqual(calls, [
      [
        '/api/mock-exams/10/attempts',
        'POST',
        { section_key: 'main', individual: true, retake: true },
      ],
    ]);
  } finally {
    globalThis.fetch = previous;
  }
});

test('submitMockSelfAssessment は自己採点結果を正しくPUT送信する', async () => {
  const previous = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push([url, init?.method, init?.body ? JSON.parse(init.body) : null]);
    return Response.json({ attempt_id: 'att-123' });
  };
  try {
    await submitMockSelfAssessment('att-123', 0, 55, true);
    assert.deepEqual(calls, [
      [
        '/api/me/mock-exam-attempts/att-123/self-assessment',
        'PUT',
        { unit_index: 0, blank_id: 55, is_correct: true },
      ],
    ]);
  } finally {
    globalThis.fetch = previous;
  }
});
