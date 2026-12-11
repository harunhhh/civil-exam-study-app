import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  appendRecordCandidates,
  manualCandidate,
} from '../../src/pages/admin/importWorkspaceDraft.ts';
function record(id) {
  const row = manualCandidate([]);
  return {
    ...row,
    key: `db:${id}`,
    origin: 'record',
    expected_id: id,
    question: { ...row.question, grade: 1, year: 2020, number: id },
  };
}

test('bulk addition preserves unsaved text, attachments and existing row order without duplicate tabs', () => {
  const edited = record(1);
  edited.question.text = '未保存の本文';
  edited.attachments = [
    { galleryId: 'draft-image', target_label: null, sub_question_number: 1 },
  ];
  const other = record(99);
  const existing = [other, edited];
  const result = appendRecordCandidates(existing, [
    record(1),
    record(2),
    record(2),
    record(3),
  ]);
  assert.deepEqual(
    result.candidates.map((row) => row.expected_id),
    [99, 1, 2, 3],
  );
  assert.equal(result.candidates[1], edited);
  assert.equal(result.candidates[1].question.text, '未保存の本文');
  assert.equal(result.candidates[1].attachments[0].galleryId, 'draft-image');
  assert.deepEqual(result.addedKeys, ['db:2', 'db:3']);
  assert.equal(result.firstIndex, 1);
  assert.equal(result.skipped, 2);
  assert.equal(existing.length, 2);
});
test('matching a CSV/manual identity preserves that draft and deleted local rows are not revived', () => {
  const draft = record(1);
  draft.key = 'manual:one';
  draft.expected_id = null;
  const deleted = { ...record(2), deleted: true };
  const result = appendRecordCandidates(
    [draft, deleted],
    [record(1), record(2)],
  );
  assert.equal(result.candidates[0], draft);
  assert.equal(result.candidates[1], deleted);
  assert.deepEqual(result.addedKeys, []);
  assert.equal(result.firstIndex, 0);
});
test('500-tab limit fails atomically while duplicates at the limit remain allowed', () => {
  const existing = Array.from({ length: 499 }, (_, i) => record(i + 1));
  assert.throws(
    () => appendRecordCandidates(existing, [record(500), record(501)]),
    /500問以内/,
  );
  assert.equal(existing.length, 499);
  const full = [...existing, record(500)];
  assert.equal(
    appendRecordCandidates(full, [record(1)]).candidates.length,
    500,
  );
});
