import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  AnnouncementLearningClient,
  getAnnouncements,
} from '../../src/api/announcements.ts';
import { restoredStart } from '../../src/api/learningSessions.ts';
const { Response } = globalThis;

const snapshot = () => ({
  session_id: 's1',
  version: 1,
  start: { grade: 2, mode: 'random', count: null },
  questions: [],
  index: 0,
  answers: {},
  results: null,
  reference: null,
  score: { correct: 0, answered: 0 },
  completed: false,
  unavailable: [],
});

test('解答確定後にだけ自動チェックし、チェック失敗を採点失敗にしない', async () => {
  const previous = globalThis.fetch;
  const calls = [];
  const messages = [];
  globalThis.fetch = async (url, init) => {
    calls.push([url, JSON.parse(init.body)]);
    return url.endsWith('/complete')
      ? new Response(JSON.stringify({ detail: 'temporary' }), { status: 503 })
      : Response.json({ ...snapshot(), completed: true });
  };
  try {
    const client = new AnnouncementLearningClient(snapshot(), 4, (message) =>
      messages.push(message),
    );
    const result = await client.command('answer', 0, { 1: '架空の解答' });
    assert.equal(result.completed, true);
    assert.equal(calls.length, 2);
    assert.equal(calls[1][0], '/api/announcements/4/complete');
    assert.deepEqual(calls[1][1], { session_id: 's1' });
    assert.match(messages[0], /解答は保存/);
  } finally {
    globalThis.fetch = previous;
  }
});

test('未完了の学習ではチェックAPIへ送らない', async () => {
  const previous = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    return Response.json(snapshot());
  };
  try {
    await new AnnouncementLearningClient(snapshot(), 4, () => {}).command(
      'draft',
      0,
      { 1: '途中' },
    );
    assert.equal(calls.length, 1);
    assert.match(calls[0], /learning-sessions/);
  } finally {
    globalThis.fetch = previous;
  }
});

test('同じリンク学習のやり直しはランダム出題に置き換えない', async () => {
  const previous = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    return Response.json(snapshot());
  };
  try {
    const client = new AnnouncementLearningClient(snapshot(), 8, () => {});
    await client.restart(restoredStart(client.snapshot));
    assert.deepEqual(calls, ['/api/announcements/8/practice']);
  } finally {
    globalThis.fetch = previous;
  }
});

test('別の学び方へ変更した後は、お知らせへ完了を誤送信しない', async () => {
  const previous = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    return Response.json({ ...snapshot(), completed: calls.length > 1 });
  };
  try {
    const client = new AnnouncementLearningClient(snapshot(), 8, () => {});
    await client.restart({ grade: 2, mode: 'year', year: 2025, count: 10 });
    await client.command('answer', 0, { 1: '解答' });
    assert.equal(
      calls.some((url) => url.endsWith('/complete')),
      false,
    );
  } finally {
    globalThis.fetch = previous;
  }
});

test('管理一覧と本人向け一覧の宛先を分ける', async () => {
  const previous = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    return Response.json({ items: [] });
  };
  try {
    await getAnnouncements(false, 2);
    await getAnnouncements(true, 1);
    assert.deepEqual(calls, [
      '/api/announcements?page=2',
      '/api/admin/announcements?page=1',
    ]);
  } finally {
    globalThis.fetch = previous;
  }
});
