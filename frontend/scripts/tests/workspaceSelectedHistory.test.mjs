import { workspaceProduction } from '../workspace-test-helpers.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { production } from '../ast-test-helpers.mjs';
const source = workspaceProduction('WorkspaceRecordsDialog');
const backupSource = production('pages/admin/workspaceBackup.ts');
const upsertWorkspaceCandidate = backupSource.fn(
  'upsertWorkspaceCandidate',
  {},
);
const row = (key, id, first = false) => ({
  key,
  expected_id: id,
  question: { number: id, version: 2 },
  attachments: [],
  ...(first ? { first_exam: { updated_at: 'new' } } : {}),
});
function setup({ missingImage = false, accept = true } = {}) {
  const existing = row('open-second', 1);
  existing.question.text = '未保存の別問題';
  const currentFirst = row('open-first', 1, true);
  const snapshotFirst = row('old-first', 1, true);
  snapshotFirst.first_exam.updated_at = 'old';
  snapshotFirst.attachments = [
    { galleryId: 'image-1', target_label: null, sub_question_number: 2 },
  ];
  const sourceSnapshot = {
    data: { candidates: [snapshotFirst] },
    formats: { 'old-first': 'choice' },
    gallery: missingImage
      ? []
      : [{ id: 'image-1', url: 'data:image/png;base64,AA==' }],
  };
  const state = {
    data: { candidates: [existing, currentFirst] },
    formats: {},
    gallery: [{ id: 'image-1', url: 'existing' }],
    saved: ['open-second', 'open-first'],
    checkpoints: 0,
    closed: false,
  };
  const restore = source.fn('restoreHistorySelection', {
    backup: {},
    working: { current: false },
    window: { confirm: () => accept },
    snapshotFromHistory: () => sourceSnapshot,
    data: state.data,
    formats: state.formats,
    upsertWorkspaceCandidate,
    checkpoint: () => state.checkpoints++,
    setData: (value) => (state.data = value),
    setFormats: (value) => (state.formats = value),
    setGallery: (fn) => (state.gallery = fn(state.gallery)),
    setSaved: (fn) => (state.saved = fn(state.saved)),
    setCurrent: (value) => (state.current = value),
    setSubNumber: () => {},
    setMode: () => {},
    setNotice: () => {},
    setHistoryError: (value) => (state.error = value),
    historyDialog: { current: { close: () => (state.closed = true) } },
    messageOf: (e) => e.message,
  });
  return { state, existing, restore };
}
test('履歴から選択した問題だけ戻し、同じIDの異なる試験と画像・更新日時を保つ', () => {
  const { state, existing, restore } = setup();
  restore({ savedAt: 'snapshot' }, ['old-first']);
  assert.equal(state.data.candidates[0], existing);
  const restored = state.data.candidates[1];
  assert.equal(restored.key, 'open-first');
  assert.equal(restored.first_exam.updated_at, 'new');
  assert.equal(restored.attachments[0].sub_question_number, 2);
  assert.equal(restored.attachments[0].galleryId, 'history:snapshot:image-1');
  assert.equal(state.gallery.length, 2);
  assert.equal(state.gallery[0].url, 'existing');
  assert.equal(state.formats['open-first'], 'choice');
  assert.deepEqual(state.saved, ['open-second']);
  assert.equal(state.checkpoints, 1);
  assert.equal(state.closed, true);
});
test('必要な画像が欠けた履歴は一切復元せず、エラーを表示する', () => {
  const { state, restore } = setup({ missingImage: true });
  const before = state.data;
  restore({ savedAt: 'snapshot' }, ['old-first']);
  assert.equal(state.data, before);
  assert.equal(state.checkpoints, 0);
  assert.equal(state.closed, false);
  assert.match(state.error, /画像/);
});
test('復元の確認を取り消すと編集・保存状態を変更しない', () => {
  const { state, restore } = setup({ accept: false });
  const before = state.data;
  restore({ savedAt: 'snapshot' }, ['old-first']);
  assert.equal(state.data, before);
  assert.equal(state.checkpoints, 0);
  assert.equal(state.closed, false);
});
