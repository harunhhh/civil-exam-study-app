import assert from 'node:assert/strict';
import { test } from 'node:test';
import { production } from '../ast-test-helpers.mjs';
const p = production('pages/learner/useQuizPage.tsx');
test('timer uses the deadline despite callback/input changes and catches up after a pause', () => {
  let now = 0,
    remaining,
    finished = 0;
  const c = {
    Date: { now: () => now },
    examDeadline: { current: 10000 },
    setTimeLeft: (v) => {
      remaining = v;
    },
    finishExam: () => {
      finished++;
    },
  };
  const tick = p.evaluate(
    p.declaration('tickExamTimer').initializer.arguments[0],
    c,
  );
  for (let i = 1; i <= 10; i++) {
    now = i * 500;
    tick();
  }
  assert.equal(remaining, 5);
  assert.equal(finished, 0);
  now = 12000;
  assert.equal(tick(), true);
  assert.equal(remaining, 0);
  assert.equal(finished, 1);
  const effect = p.nodes.find(
    (n) =>
      p.ts.isCallExpression(n) &&
      n.expression.getText(p.source) === 'useEffect' &&
      n.arguments[0]?.getText(p.source).includes('tickExamTimer()'),
  );
  assert.doesNotMatch(
    effect.arguments[1].getText(p.source),
    /finishExam|answers/,
  );
});
test('retry after partial grading resends only failed questions', async () => {
  const attempts = [];
  let fail = true;
  const c = {
    busy: false,
    completed: false,
    finishingExam: { current: false },
    examSubmissions: { current: new Map() },
    allAnswers: { 0: { 1: 'first' } },
    index: 1,
    answers: { 2: 'last' },
    session: [{ question_id: 1 }, { question_id: 2 }],
    EXPERINCE_QUESTION_ID: -1,
    EXPERINCE_BLANK_ID: -2,
    setBusy: (v) => {
      c.busy = v;
    },
    setNotice: () => {},
    setExamResults: () => {},
    setSelectedReviewIndex: () => {},
    setScore: (v) => {
      c.score = v;
    },
    setCompleted: (v) => {
      c.completed = v;
    },
    setTimeUp: () => {},
    live: {
      grade: async (q) => {
        attempts.push(q.question_id);
        if (q.question_id === 2 && fail) {
          fail = false;
          throw Error('temporary');
        }
        return [{ blank_id: q.question_id, is_correct: true }];
      },
    },
  };
  const finish = p.evaluate(
    p.declaration('finishExam').initializer.arguments[0],
    c,
  );
  await Promise.all([finish(), finish()]);
  assert.equal(c.completed, false);
  await finish();
  assert.deepEqual(attempts, [1, 2, 2]);
  assert.equal(c.completed, true);
  assert.deepEqual(c.score, { correct: 2, answered: 2 });
});
test('switching saved practice to mock uses mock creation, not practice restart', async () => {
  let created = 0,
    restarted = 0;
  let applied = false;
  const c = {
    busy: false,
    beginning: { current: false },
    persistence: {
      restart: async () => {
        restarted++;
        return { session_id: 'return-to-practice', version: 1 };
      },
    },
    live: {
      createSession: async () => {
        created++;
        return [];
      },
    },
    ensureMockQuestions: (rows) => rows,
    examDeadline: { current: 0 },
    examSubmissions: { current: new Map() },
    reviewSession: { current: 'old' },
    reviewVersion: { current: 1 },
    applySnapshot: () => {
      applied = true;
    },
    EXPERINCE_BLANK_ID: -2,
    DEFAULT_EXPERIENCE_TEXT: 'memo',
    questionRef: { current: null },
    dialogRef: { current: null },
  };
  for (const node of p.nodes)
    if (p.ts.isIdentifier(node) && /^set[A-Z]/.test(node.text))
      c[node.text] = () => {};
  c.live.persistence = c.persistence;
  await p.fn('begin', c)({ grade: 1, mode: 'test', count: 10 });
  assert.equal(created, 1);
  assert.equal(restarted, 0);
  c.persistence = undefined;
  await p.fn('begin', c)({ grade: 1, mode: 'random', count: 10 });
  assert.equal(created, 1);
  assert.equal(restarted, 1);
  assert.equal(applied, true);
});
