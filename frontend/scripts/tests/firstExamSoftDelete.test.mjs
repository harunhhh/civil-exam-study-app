import { workspaceProduction } from '../workspace-test-helpers.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const page = workspaceProduction('WorkspaceRecordsDialog');
const first = {
  key: 'db:first:1',
  expected_id: 1,
  deleted: false,
  first_exam: { id: 1, text: '未保存の編集', updated_at: 'old' },
  question: { grade: 2, year: 2026, number: 1 },
};
const second = {
  key: 'db:second:1',
  expected_id: 1,
  deleted: false,
  question: { grade: 2, year: 2026, number: 1, version: 3 },
};

function setup() {
  const state = {
    data: {
      candidates: [
        globalThis.structuredClone(first),
        globalThis.structuredClone(second),
      ],
    },
    saved: [first.key, second.key],
    calls: [],
  };
  const restored = {
    id: 1,
    text: 'DB保存済みの文',
    updated_at: 'new',
    deleted_at: null,
  };
  const context = {
    working: { current: false },
    window: { confirm: () => true },
    formatEraYear: String,
    data: state.data,
    run: async (_, action) => {
      await action();
      return true;
    },
    deleteFirstExamQuestion: async (id) =>
      state.calls.push(['delete-first', id]),
    restoreFirstExamQuestion: async (id) => {
      state.calls.push(['restore-first', id]);
      return restored;
    },
    deleteImportQuestion: async (id) => state.calls.push(['delete-second', id]),
    restoreImportQuestion: async (id) =>
      state.calls.push(['restore-second', id]),
    reloadFirstExamRecords: async () => {},
    setData: (update) => {
      state.data = update(state.data);
    },
    setSaved: (update) => {
      state.saved = update(state.saved);
    },
    setNotice: () => {},
  };
  return { state, context, change: page.fn('changeQuestionDeleted', context) };
}

test('一次の削除は一次APIを使い、同じIDの二次タブと保存状態を変えない', async () => {
  const { state, change } = setup();
  assert.equal(await change(first, false), true);
  assert.deepEqual(state.calls, [['delete-first', 1]]);
  assert.equal(state.data.candidates[0].deleted, true);
  assert.deepEqual(state.data.candidates[1], second);
  assert.deepEqual(state.saved, [second.key]);
});

test('一次の復元で未保存の入力を保ち、次の保存に使う更新日時を更新する', async () => {
  const { state, change } = setup();
  state.data.candidates[0].deleted = true;
  const restored = await change(first, true);
  assert.equal(restored.updated_at, 'new');
  assert.deepEqual(state.calls, [['restore-first', 1]]);
  const row = state.data.candidates[0];
  assert.equal(row.deleted, false);
  assert.equal(row.first_exam.text, '未保存の編集');
  assert.equal(row.first_exam.updated_at, 'new');
  assert.deepEqual(state.data.candidates[1], second);
});

test('二次の削除・復元は従来APIのままで、同じIDの一次を変えない', async () => {
  const { state, change } = setup();
  await change(second, false);
  assert.equal(state.data.candidates[1].deleted, true);
  await change(second, true);
  assert.equal(state.data.candidates[1].deleted, false);
  assert.deepEqual(state.data.candidates[0], first);
  assert.deepEqual(state.calls, [
    ['delete-second', 1],
    ['restore-second', 1],
  ]);
});

test('削除済み一覧も一次を取得し、取り消し・API失敗時はタブを変更しない', async () => {
  const { state, context } = setup();
  context.window.confirm = () => false;
  await page.fn('changeQuestionDeleted', context)(first, false);
  assert.deepEqual(state.calls, []);
  context.window.confirm = () => true;
  context.deleteFirstExamQuestion = async () => {
    throw new Error('offline');
  };
  await assert.rejects(
    page.fn('changeQuestionDeleted', context)(first, false),
    /offline/,
  );
  assert.deepEqual(state.data.candidates, [first, second]);
  let requested;
  let selectedSubfield = '11';
  const load = page.fn('openRecords', {
    setRecordSubfield: (value) => {
      selectedSubfield = value;
    },
    run: async (_, action) => action(),
    getWorkspaceRecords: async () => [],
    fetchAllFirstExamQuestions: async (deleted) => {
      requested = deleted;
      return [];
    },
    ...Object.fromEntries(
      [
        'setRecords',
        'setFirstExamRecords',
        'setRecordPreview',
        'setFirstExamPreview',
        'setRecordView',
        'setRecordQuery',
        'setRecordBulkError',
        'setSelectedRecords',
        'setRecordYear',
        'setRecordGrade',
        'setRecordField',
        'setRecordExplanation',
        'setRecordExamType',
        'setRecordPeriod',
      ].map((name) => [name, () => {}]),
    ),
    recordsDialog: { current: { showModal() {} } },
  });
  await load('deleted');
  assert.equal(requested, true);
  assert.equal(selectedSubfield, '');
  selectedSubfield = '21';
  await load('active');
  assert.equal(requested, false);
  assert.equal(selectedSubfield, '');
});
