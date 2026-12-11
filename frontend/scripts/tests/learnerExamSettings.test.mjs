import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  getLearnerExamSettings,
  getSelectableExamDates,
  saveLearnerExamSettings,
} from '../../src/api/learnerExamSettings.ts';
const settings = {
  target_grade: 'both',
  is_studying: true,
  selected_exam_date_ids: [2, 5],
  selected_exam_dates: [],
};
test('GET uses authenticated learner endpoint without sending a user ID', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    calls.push({ path, options });
    return { ok: true, json: async () => settings };
  });
  assert.deepEqual(await getLearnerExamSettings(), settings);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/api/me/exam-settings');
  assert.equal(calls[0].options.credentials, 'same-origin');
  assert.equal(calls[0].options.body, undefined);
});
test('saving grade and studying retains selected IDs and accepts canonical server state', async (t) => {
  const calls = [];
  const returned = { ...settings, selected_exam_date_ids: [2] };
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    calls.push({ path, options });
    return { ok: true, json: async () => returned };
  });
  const draft = {
    target_grade: '1',
    is_studying: false,
    selected_exam_date_ids: [2, 5],
    user_id: 999,
  };
  assert.deepEqual(await saveLearnerExamSettings(draft), returned);
  assert.equal(calls[0].path, '/api/me/exam-settings');
  assert.equal(calls[0].options.method, 'PUT');
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    target_grade: '1',
    is_studying: false,
    selected_exam_date_ids: [2, 5],
  });
  assert.deepEqual(draft.selected_exam_date_ids, [2, 5]);
});
test('clear sends null/false/empty and save failure leaves the draft intact', async (t) => {
  const draft = {
    target_grade: null,
    is_studying: false,
    selected_exam_date_ids: [],
  };
  const copy = globalThis.structuredClone(draft);
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    assert.deepEqual(JSON.parse(options.body), copy);
    return {
      ok: false,
      status: 503,
      json: async () => ({ detail: '保存できません。' }),
    };
  });
  await assert.rejects(saveLearnerExamSettings(draft), /保存できません。/);
  assert.deepEqual(draft, copy);
});

test('candidate API uses the paged learner endpoint without admin access', async (t) => {
  const exams = [
    {
      exam_date_id: 1,
      name: '試験',
      exam_date: '2026-11-15',
      grade: '1',
      version: 1,
    },
  ];
  const paths = [];
  t.mock.method(globalThis, 'fetch', async (path) => {
    paths.push(path);
    return { ok: true, json: async () => ({ items: exams, total: 1 }) };
  });
  assert.deepEqual(await getSelectableExamDates(), exams);
  assert.deepEqual(paths, ['/api/exam-dates?page=1&per_page=100']);
});
test('paged candidates fetch all pages including dates beyond the first page', async (t) => {
  const first = Array.from({ length: 100 }, (_, i) => ({
    exam_date_id: i + 1,
  }));
  const paths = [];
  t.mock.method(globalThis, 'fetch', async (path) => {
    paths.push(path);
    return {
      ok: true,
      json: async () => ({
        items: path.includes('page=1&') ? first : [{ exam_date_id: 101 }],
        total: 101,
      }),
    };
  });
  const exams = await getSelectableExamDates();
  assert.equal(exams.length, 101);
  assert.equal(exams[100].exam_date_id, 101);
  assert.equal(paths.length, 2);
});
test('incomplete, repeated, malformed or failed candidate pages never return a partial list', async (t) => {
  for (const payload of [
    [],
    { items: [], total: 2 },
    { items: [{ exam_date_id: 1 }], total: 2 },
    { items: [], total: '2' },
    {},
  ]) {
    const mock = t.mock.method(globalThis, 'fetch', async () => ({
      ok: true,
      json: async () => payload,
    }));
    await assert.rejects(getSelectableExamDates(), /試験日の一覧/);
    mock.mock.restore();
  }
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: false,
    status: 503,
    json: async () => ({ detail: '一覧を取得できません。' }),
  }));
  await assert.rejects(getSelectableExamDates(), /一覧を取得できません/);
});
