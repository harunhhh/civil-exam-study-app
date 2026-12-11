import { workspaceProduction } from '../workspace-test-helpers.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { production } from '../ast-test-helpers.mjs';
import {
  firstExamImagePaths,
  prepareFirstExamImages,
} from '../../src/pages/admin/firstExamImages.ts';
import { appendCsvCandidates } from '../../src/pages/admin/importWorkspaceDraft.ts';

const page = workspaceProduction('WorkspaceRecordsDialog');
const candidateFromFirstExam = page.fn('candidateFromFirstExam', {
  firstExamImagePaths,
  firstExamAnswer: page.fn('firstExamAnswer', {}),
});
const row = {
  grade: 2,
  year: 2026,
  period: '前期',
  number: 1,
  text: '架空の問題',
  choice_1: 'A',
  choice_2: 'B',
  choice_3: 'C',
  choice_4: 'D',
  correct_choice: 2,
  is_valid: true,
  field_name: '分野B',
  subfield_name: '共通名',
};
const original = {
  ...row,
  id: 7,
  updated_at: '2026-11-02T00:00:00',
  image_file: 'images/fixture.png',
  image_files: ['images/fixture.png'],
};

async function load(records = [original]) {
  let state;
  await page.fn('loadCsv', {
    questionFile: {},
    answerFile: null,
    data: null,
    metadata: {
      fields: [
        { id: 1, name: '分野A' },
        { id: 2, name: '分野B' },
      ],
      subfields: [
        { id: 10, field_id: 1, name: '共通名' },
        { id: 20, field_id: 2, name: '共通名' },
      ],
    },
    firstExamRecords: records,
    checkpoint() {},
    run: async (_, fn) => fn(),
    setCsvErrorDetails() {},
    detectFirstExamCsv: async () => true,
    previewFirstExamCsv: async () => ({
      items: [row],
      invalid_rows: 0,
      total_rows: 1,
    }),
    firstExamImagePaths,
    candidateFromFirstExam,
    appendCsvCandidates,
    setData: (value) => {
      state = value;
    },
    setCurrent() {},
    setSubNumber() {},
    setCsvReceipt() {},
    setNotice() {},
  })();
  return state.candidates[0];
}

test('既存一次問題のCSV下書きは読込時の更新日時と画像を保持する', async () => {
  const draft = await load();
  assert.equal(draft.first_exam.id, original.id);
  assert.equal(draft.first_exam.updated_at, original.updated_at);
  assert.deepEqual(draft.first_exam.image_files, original.image_files);
});

test('一次CSVの同名小分類は指定された親分野のものを選ぶ', async () => {
  const draft = await load();
  assert.equal(draft.first_exam.field_id, 2);
  assert.equal(draft.first_exam.subfield_id, 20);
});

test('新規一次CSVの下書きには既存問題のIDや更新日時を付けない', async () => {
  const draft = await load([]);
  assert.equal(draft.first_exam.id, 0);
  assert.equal(draft.first_exam.updated_at, undefined);
});

test('CSVからの保存は一覧再取得後も読込時の更新日時を送る', async () => {
  const draft = await load();
  let sent;
  const updateFirstExamQuestion = production('api/firstExam.ts').fn(
    'updateFirstExamQuestion',
    {
      api: async (_, options) => {
        sent = JSON.parse(options.body);
        return { ...original, ...sent };
      },
    },
  );
  await page.fn('register', {
    candidate: draft,
    registered: false,
    firstExamRecords: [{ ...original, updated_at: '2026-11-02T01:00:00' }],
    gallery: [],
    selectedIndex: 0,
    data: { candidates: [draft] },
    saved: [],
    window: { confirm: () => true },
    run: async (_, fn) => fn(),
    SAVE_MESSAGE: '',
    prepareFirstExamImages,
    uploadFirstExamImage() {},
    updateFirstExamQuestion,
    candidateFromFirstExam,
    formatEraYear: String,
    reloadFirstExamRecords: async () => {},
    finishSavedTab() {},
    setData() {},
    setGallery() {},
    setSaved() {},
    setNotice() {},
  })();
  assert.equal(sent.expected_updated_at, original.updated_at);
  assert.equal(sent.text, row.text);
});
