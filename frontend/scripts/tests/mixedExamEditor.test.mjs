import { workspaceProduction } from '../workspace-test-helpers.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { production } from '../ast-test-helpers.mjs';

const page = workspaceProduction('WorkspaceRecordsDialog');
const candidateFromRecord = production('api/importWorkspace.ts').fn(
  'candidateFromRecord',
  {},
);
const upsertWorkspaceCandidate = production(
  'pages/admin/workspaceBackup.ts',
).fn('upsertWorkspaceCandidate', {});
const record = {
  question_id: 7,
  grade: 2,
  year: 2026,
  number: 1,
  text: '二次の登録済み本文',
  question_type: 'short_answer',
  blanks: [],
};
const second = candidateFromRecord(record);
const first = {
  ...second,
  key: 'db:first:7',
  first_exam: { id: 7 },
  question: { ...second.question, text: '一次の未保存本文' },
  attachments: [{ galleryId: 'fixture', target_label: null }],
};

function open(existing) {
  let state;
  let selected;
  page.fn('openRecord', {
    data: { candidates: existing },
    candidateFromRecord,
    upsertWorkspaceCandidate,
    setEditingReportId() {},
    setData: (value) => {
      state = value;
    },
    setCurrent: (value) => {
      selected = value;
    },
    setSubNumber() {},
    setExplanationImageLabel() {},
    setSaved() {},
    recordsDialog: { current: null },
    setMode() {},
    setError() {},
  })(record);
  return { rows: state.candidates, selected };
}

test('一次と二次のIDが同じでも二次問題を新しいタブで開き、一次の未保存内容を保持する', () => {
  const { rows, selected } = open([first]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0], first);
  assert.equal(rows[selected].key, 'db:7');
  assert.equal(rows[selected].question.text, record.text);
  assert.equal(first.attachments.length, 1);
});

test('同じIDの一次タブが先にあっても編集中の二次タブを再利用する', () => {
  const edited = {
    ...second,
    question: { ...second.question, text: '二次の未保存本文' },
  };
  const { rows, selected } = open([first, edited]);
  assert.equal(rows.length, 2);
  assert.equal(selected, 1);
  assert.equal(rows[selected], edited);
  assert.equal(rows[0], first);
});
