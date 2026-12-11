import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  closeWorkspaceTab,
  manualCandidate,
} from '../../src/pages/admin/importWorkspaceDraft.ts';
const draft = (number) => {
  const row = manualCandidate([]);
  row.question.number = number;
  return row;
};
test('closing a saved tab leaves the underlying candidate unchanged and selects the next active tab', () => {
  const first = { ...draft(1), expected_id: 1, saved_in_workspace: true };
  const deleted = { ...draft(2), deleted: true };
  const last = draft(3);
  const rows = [first, deleted, last];
  const result = closeWorkspaceTab(rows, first.key, 0);
  assert.deepEqual(result.candidates, [deleted, last]);
  assert.equal(result.current, 1);
  assert.equal(first.deleted, false);
  assert.equal(first.expected_id, 1);
  assert.equal(rows.length, 3);
});
test('closing a different tab preserves the active row and its unsaved text and attachments', () => {
  const rows = [draft(1), draft(2), draft(3)];
  rows[2].question.text = '未保存の本文';
  rows[2].attachments = [{ galleryId: 'local', target_label: null }];
  const result = closeWorkspaceTab(rows, rows[0].key, 2);
  assert.equal(result.current, 1);
  assert.equal(result.candidates[1], rows[2]);
  assert.equal(result.candidates[1].question.text, '未保存の本文');
  assert.equal(result.candidates[1].attachments[0].galleryId, 'local');
});
test('closing the last active tab or only tab is safe, and deleted rows are not activated', () => {
  const first = draft(1);
  const last = draft(2);
  const deleted = { ...draft(3), deleted: true };
  assert.equal(
    closeWorkspaceTab([first, last, deleted], last.key, 1).current,
    0,
  );
  assert.deepEqual(closeWorkspaceTab([first], first.key, 0), {
    candidates: [],
    current: 0,
  });
  assert.deepEqual(closeWorkspaceTab([first], 'missing', 0), {
    candidates: [first],
    current: 0,
  });
});
