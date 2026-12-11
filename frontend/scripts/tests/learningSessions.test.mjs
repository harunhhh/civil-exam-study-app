import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers';
import {
  LearningSessionClient,
  restoredStart,
  startLearning,
  resumeLearning,
} from '../../src/api/learningSessions.ts';

const initial = () => ({
  session_id: 'fictional-session',
  version: 1,
  start: { grade: 2, mode: 'random', count: null },
  questions: [{ question_id: 1, blanks: [{ blank_id: 1 }] }],
  index: 0,
  answers: {},
  results: null,
  reference: null,
  score: { correct: 0, answered: 0 },
  completed: false,
  unavailable: [],
});
const ok = (snapshot) => ({
  ok: true,
  status: 200,
  json: async () => snapshot,
});

test('start encodes all questions as null and resume reads only the selected grade', async (t) => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    requests.push({ path, ...options });
    return ok(initial());
  });
  const created = await startLearning({
    grade: 2,
    mode: 'random',
    count: Infinity,
  });
  assert.equal(restoredStart(created.snapshot).count, Infinity);
  assert.deepEqual(JSON.parse(requests[0].body), {
    grade: 2,
    mode: 'random',
    count: null,
  });
  const restored = await resumeLearning(2);
  assert.deepEqual(restored.snapshot, created.snapshot);
  assert.equal(requests[1].path, '/api/me/learning-sessions/latest?grade=2');
  assert.equal(requests[1].credentials, 'same-origin');
});

test('empty resume and failed saves surface errors instead of creating a new session', async (t) => {
  const requests = [];
  const mock = t.mock.method(globalThis, 'fetch', async (path) => {
    requests.push(path);
    return ok(null);
  });
  await assert.rejects(resumeLearning(1), /中断した学習はありません/);
  assert.deepEqual(requests, ['/api/me/learning-sessions/latest?grade=1']);
  mock.mock.mockImplementation(async () => {
    throw new Error('offline');
  });
  await assert.rejects(
    startLearning({ grade: 2, mode: 'random', count: 10 }),
    /接続できません/,
  );
});

test('home year/random payloads omit the empty field from the shared form', async (t) => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (_path, options) => {
    requests.push(JSON.parse(options.body));
    return ok(initial());
  });
  await startLearning({
    grade: 2,
    mode: 'year',
    field: '',
    year: 2025,
    count: 2,
  });
  await startLearning({ grade: 2, mode: 'random', field: '', count: 10 });
  assert.deepEqual(requests, [
    { grade: 2, mode: 'year', year: 2025, count: 2 },
    { grade: 2, mode: 'random', count: 10 },
  ]);
});

test('draft and answer requests are serialized with the acknowledged version', async (t) => {
  let snapshot = initial();
  const commands = [];
  let finishDraft;
  t.mock.method(globalThis, 'fetch', async (_path, options) => {
    const command = JSON.parse(options.body);
    commands.push(command);
    if (command.action === 'draft')
      await new Promise((resolve) => {
        finishDraft = resolve;
      });
    snapshot = {
      ...snapshot,
      version: snapshot.version + 1,
      answers: command.answers,
    };
    return ok(snapshot);
  });
  const client = new LearningSessionClient(snapshot);
  const draft = client.command('draft', 0, { 1: '入力' });
  await new Promise((resolve) => setImmediate(resolve));
  const answer = client.command('answer', 0, { 1: '確定' });
  assert.equal(commands.length, 1);
  finishDraft();
  await Promise.all([draft, answer]);
  assert.deepEqual(
    commands.map((c) => [c.action, c.version]),
    [
      ['draft', 1],
      ['answer', 2],
    ],
  );
  assert.notEqual(commands[0].operation_id, commands[1].operation_id);
  assert.equal(client.snapshot.answers[1], '確定');
});

test('a lost grading response is retried with the same operation ID without a second answer', async (t) => {
  const commands = [];
  const graded = {
    ...initial(),
    version: 3,
    answers: { 1: '回答' },
    results: [{ blank_id: 1, is_correct: true }],
    score: { correct: 1, answered: 1 },
  };
  t.mock.method(globalThis, 'fetch', async (_path, options) => {
    commands.push(JSON.parse(options.body));
    if (commands.length === 1) throw new Error('response lost');
    return ok(graded);
  });
  const client = new LearningSessionClient(initial());
  await assert.rejects(client.command('answer', 0, { 1: '回答' }));
  assert.deepEqual(await client.command('answer', 0, { 1: '回答' }), graded);
  assert.equal(commands.length, 2);
  assert.deepEqual(commands[0], commands[1]);
});

test('autosave after a lost grading response recovers the result without overwriting it', async (t) => {
  const commands = [];
  const graded = {
    ...initial(),
    version: 3,
    results: [{ blank_id: 1, is_correct: true }],
    answers: { 1: '回答' },
  };
  t.mock.method(globalThis, 'fetch', async (_path, options) => {
    commands.push(JSON.parse(options.body));
    if (commands.length === 1) throw new Error('response lost');
    return ok(graded);
  });
  const client = new LearningSessionClient(initial());
  await assert.rejects(client.command('answer', 0, { 1: '回答' }));
  assert.deepEqual(await client.command('draft', 0, { 1: '回答' }), graded);
  assert.equal(commands.length, 2);
  assert.equal(commands[1].action, 'answer');
});

test('old drafts are never saved to the next question after a recovered self-assessment', async (t) => {
  const commands = [];
  const advanced = { ...initial(), index: 1, version: 3 };
  t.mock.method(globalThis, 'fetch', async (_path, options) => {
    commands.push(JSON.parse(options.body));
    if (commands.length === 1) throw new Error('response lost');
    return ok(advanced);
  });
  const client = new LearningSessionClient(initial());
  await assert.rejects(client.command('judge', 0, { 1: '記述' }, true));
  assert.deepEqual(
    await client.command('draft', 0, { 1: '古い入力' }),
    advanced,
  );
  assert.equal(commands.length, 2);
});

test('conflicting tabs stop writes until the user reopens the saved session', async (t) => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls += 1;
    return {
      ok: false,
      status: 409,
      json: async () => ({ detail: '別の画面で学習が更新されました' }),
    };
  });
  const client = new LearningSessionClient(initial());
  await assert.rejects(client.command('draft', 0, { 1: '入力' }), /別の画面/);
  await assert.rejects(client.command('answer', 0, { 1: '入力' }), /別の画面/);
  assert.equal(calls, 1);
});

test('pending updates stay visible when input returns to the last acknowledged value', async (t) => {
  const snapshot = { ...initial(), answers: { 1: '元の入力' } };
  const client = new LearningSessionClient(snapshot);
  const commands = [];
  let release;
  t.mock.method(globalThis, 'fetch', async (_path, options) => {
    const command = JSON.parse(options.body);
    commands.push(command);
    if (commands.length === 1)
      await new Promise((resolve) => {
        release = resolve;
      });
    return ok({
      ...snapshot,
      version: command.version + 1,
      answers: command.answers,
    });
  });
  const first = client.command('draft', 0, { 1: '変更中' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(client.hasPendingUpdates, true);
  assert.equal(client.snapshot.answers[1], '元の入力');
  const reverted = client.command('draft', 0, { 1: '元の入力' });
  release();
  await first;
  await reverted;
  assert.equal(client.hasPendingUpdates, false);
  assert.equal(client.snapshot.answers[1], '元の入力');
  assert.deepEqual(
    commands.map((c) => c.answers[1]),
    ['変更中', '元の入力'],
  );
});

test('a lost response remains pending until recovery succeeds', async (t) => {
  const client = new LearningSessionClient(initial());
  const mock = t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('offline');
  });
  await assert.rejects(client.command('draft', 0, { 1: '入力' }));
  assert.equal(client.hasPendingUpdates, true);
  mock.mock.mockImplementation(async () =>
    ok({ ...initial(), version: 2, answers: { 1: '入力' } }),
  );
  await client.command('draft', 0, { 1: '入力' });
  assert.equal(client.hasPendingUpdates, false);
});
