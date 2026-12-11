import assert from 'node:assert/strict';
import { test } from 'node:test';
import { production } from '../ast-test-helpers.mjs';
const { setTimeout } = globalThis;

// 開発サーバ（React StrictMode）では、受験画面の読み込みが「実行→片付け→実行」と2回動く。
// 解き直し（retake）の開始を2回送ると2回目が409になり、問題が表示されなかった。
const page = production('pages/learner/MockExamPracticePage.tsx');

const loadEffect = page.nodes.find(
  (node) =>
    page.ts.isCallExpression(node) &&
    node.expression.getText(page.source) === 'useEffect' &&
    /\battemptId\b/.test(node.arguments[1]?.getText(page.source) ?? '') &&
    /\breload\b/.test(node.arguments[1]?.getText(page.source) ?? ''),
);

function fixture() {
  const calls = [];
  const pending = [];
  const context = {
    examId: 2,
    sectionKey: 'main',
    individual: true,
    attemptId: undefined,
    reload: 0,
    mounted: { current: true },
    isRetakeRequested: { current: true },
    isRandomizeRequested: { current: false },
    pendingLoad: { current: null },
    applied: [],
    errors: [],
    startMockAttempt(...args) {
      calls.push(args);
      return new Promise((resolve, reject) =>
        pending.push({ resolve, reject }),
      );
    },
    getMockAttempt() {
      throw new Error('解き直しでは既存の受験を読み込まない');
    },
    apply(value) {
      context.applied.push(value);
    },
    setError(value) {
      context.errors.push(value);
    },
  };
  const effect = () => page.evaluate(loadEffect.arguments[0], context)();
  return { context, calls, pending, effect };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test('StrictMode の二重実行でも、解き直しの開始は1回だけ送り、その結果を表示する', async () => {
  assert.ok(loadEffect, '受験画面の読み込み処理が見つからない');
  const { context, calls, pending, effect } = fixture();
  const cleanup = effect();
  cleanup();
  effect();
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], [2, 'main', true, true, false]);
  const started = { attempt_id: 'att-1', answers: {} };
  pending[0].resolve(started);
  await settle();
  assert.deepEqual(context.applied, [started]);
  assert.deepEqual(context.errors, []);
  assert.equal(context.isRetakeRequested.current, false);
  assert.equal(context.pendingLoad.current, null);
});

test('送信が終わったあとの再読み込みは、新しく送る', async () => {
  const { context, calls, pending, effect } = fixture();
  effect();
  pending[0].resolve({ attempt_id: 'att-1', answers: {} });
  await settle();
  context.reload = 1;
  effect();
  assert.equal(calls.length, 2);
  // 1回目で解き直しは終わっているので、再読み込みでは retake を送らない
  assert.deepEqual(calls[1], [2, 'main', true, false, false]);
});

test('送信が失敗したあとの再読み込みも、新しく送る', async () => {
  const { context, calls, pending, effect } = fixture();
  effect();
  pending[0].reject(new Error('受験を開始できませんでした。'));
  await settle();
  assert.deepEqual(context.errors, ['受験を開始できませんでした。']);
  assert.equal(context.pendingLoad.current, null);
  context.reload = 1;
  effect();
  assert.equal(calls.length, 2);
});
