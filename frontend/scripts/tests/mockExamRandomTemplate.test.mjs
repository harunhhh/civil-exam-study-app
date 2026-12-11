import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
const { Response } = globalThis;
import { startMockAttempt } from '../../src/api/mockExamAttempts.ts';

test('startMockAttempt は randomize フラグを正しく送信する', async () => {
  const previous = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push([url, init?.method, init?.body ? JSON.parse(init.body) : null]);
    return Response.json({ attempt_id: 'att-random-1' });
  };
  try {
    await startMockAttempt(10, 'main', true, true, true);
    assert.deepEqual(calls, [
      [
        '/api/mock-exams/10/attempts',
        'POST',
        {
          section_key: 'main',
          individual: true,
          retake: true,
          randomize: true,
        },
      ],
    ]);
  } finally {
    globalThis.fetch = previous;
  }
});

test('PublishedMockPicker は学習者向けのランダム出題リンクを出さない（ランダムは管理者が問題を選ぶときに使う）', () => {
  const pickerPath = path.resolve('src/components/PublishedMockPicker.tsx');
  const code = fs.readFileSync(pickerPath, 'utf8');
  assert.ok(!code.includes('published-mock-random'));
  assert.ok(!code.includes('randomize=1'));
  assert.ok(!code.includes('ランダム出題で解く'));
});

test('MockExamPracticePage は randomize 引数とURLパラメータを解釈する', () => {
  const pagePath = path.resolve('src/pages/learner/MockExamPracticePage.tsx');
  const code = fs.readFileSync(pagePath, 'utf8');
  assert.ok(code.includes('randomize: initialRandomize = false'));
  assert.ok(code.includes("search).get('randomize') === '1'"));
  assert.ok(code.includes('shouldRandomize'));
});
