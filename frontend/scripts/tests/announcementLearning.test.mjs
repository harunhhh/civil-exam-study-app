import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { production } from '../ast-test-helpers.mjs';
import { linkedQuestionLabel } from '../../src/components/announcementLinks.ts';
import {
  getNoticeLearningProgress,
  getNoticeSubmittedAnswers,
} from '../../src/api/announcementLearning.ts';
test('progress is read only, uses paged admin endpoint and preserves untracked vs zero', async (t) => {
  const paths = [];
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    paths.push(path);
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.body, undefined);
    return {
      ok: true,
      json: async () => ({
        tracking_status: 'not_tracked',
        target_count: null,
        completed_count: null,
        items: [],
      }),
    };
  });
  const result = await getNoticeLearningProgress(7, 2);
  assert.equal(result.target_count, null);
  assert.deepEqual(paths, [
    '/api/admin/announcements/7/learning-progress?page=2&per_page=10',
  ]);
});
test('first pages requested together are fetched in one batch, missing ones fall back to the single endpoint', async (t) => {
  const paths = [];
  const progress = (id) => ({
    tracking_status: 'tracked',
    target_count: id,
    completed_count: 0,
    items: [],
  });
  t.mock.method(globalThis, 'fetch', async (path) => {
    paths.push(path);
    const json = path.startsWith('/api/admin/announcements/learning-progress?')
      ? { items: { 1: progress(1), 2: progress(2), 3: null } }
      : progress(Number(path.split('/')[4]));
    return { ok: true, json: async () => json };
  });
  const results = await Promise.all([
    getNoticeLearningProgress(1),
    getNoticeLearningProgress(2),
    getNoticeLearningProgress(1),
    getNoticeLearningProgress(3),
  ]);
  assert.deepEqual(
    results.map((row) => row.target_count),
    [1, 2, 1, 3],
  );
  assert.deepEqual(paths, [
    '/api/admin/announcements/learning-progress?ids=1&ids=2&ids=3&per_page=10',
    '/api/admin/announcements/3/learning-progress?page=1&per_page=10',
  ]);
});
test('answer detail is bound to its announcement and server denial is not converted to empty answers', async (t) => {
  t.mock.method(globalThis, 'fetch', async (path) => {
    assert.equal(path, '/api/admin/announcements/7/learning-runs/run-1');
    return {
      ok: false,
      status: 403,
      json: async () => ({ detail: '管理者のみ利用できます。' }),
    };
  });
  await assert.rejects(getNoticeSubmittedAnswers(7, 'run-1'), /管理者/);
});
test('AnnouncementLearningProgress はユーザ別正答率を表示し、対象者一覧の開閉文言と0人時のページ送りを適切に扱う', () => {
  const source = production('components/AnnouncementLearningProgress.tsx');
  const progressData = {
    tracking_status: 'tracked',
    target_count: 2,
    completed_count: 1,
    average_accuracy_rate: 80,
    total: 2,
    page: 1,
    per_page: 10,
    items: [
      {
        recipient_id: 1,
        user_id: 2,
        name: '山田太郎',
        status: 'completed',
        completed_at: '2026-11-06T01:00:00Z',
        latest_completed_run_id: 'run-1',
        correct_count: 4,
        graded_count: 5,
        ungraded_count: 0,
        accuracy_rate: 80,
      },
      {
        recipient_id: 2,
        user_id: 3,
        name: '佐藤花子',
        status: 'not_started',
        completed_at: null,
        latest_completed_run_id: null,
        correct_count: null,
        graded_count: null,
        ungraded_count: 0,
        accuracy_rate: null,
      },
    ],
  };
  const states = [progressData, 1, 0, true, '', null, '', null];
  let idx = 0;
  const Component = source.fn('AnnouncementLearningProgress', {
    React,
    useEffect() {},
    useRef: () => ({ current: null }),
    useState: () => [states[idx++], () => {}],
    Button: 'button',
    Dialog: 'dialog',
    DialogHeader: () => null,
    useId: () => 'progress-test',
    statusLabel: {
      not_started: '未着手',
      in_progress: '学習中',
      completed: '完了',
    },
    dateTime: () => '2026/11/06 10:00',
  });
  const html = renderToStaticMarkup(
    React.createElement(Component, { noticeId: 1 }),
  );
  assert.ok(html.includes('平均正答率：'));
  assert.ok(html.includes('80%'));
  assert.ok(html.includes('対象者一覧を閉じる'));
  assert.ok(!html.includes('対象者を閉じる'));
  assert.ok(html.includes('正答率：80%（4/5問正解）'));
  assert.ok(html.includes('正答率：未解答'));
  // 2人 <= 10人(per_page) のため不要なページ送りボタンは表示しない
  assert.ok(!html.includes('前の対象者'));
});
test('LinkedQuestionHomePanel は1次試験リンクも含めて大問数を表示し、0大問と誤表示しない', () => {
  const source = production('components/LinkedQuestionHomePanel.tsx');
  const notices = [
    {
      announcement_id: 11,
      title: '1次試験の配信',
      status: 'published',
      question_ids: [],
      first_exam_question_ids: [101, 102],
    },
  ];
  const states = [notices, 1, false, 'published', '', 0];
  let idx = 0;
  const Component = source.fn('LinkedQuestionHomePanel', {
    React,
    linkedQuestionLabel,
    useEffect() {},
    useState: () => [states[idx++], () => {}],
    AnnouncementLearningProgress: () => null,
    Field: 'div',
    Select: 'select',
  });
  const html = renderToStaticMarkup(React.createElement(Component));
  assert.ok(html.includes('リンクした問題：2大問（1次試験）'));
  assert.ok(!html.includes('0大問'));
});
