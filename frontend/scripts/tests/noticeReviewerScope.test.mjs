import assert from 'node:assert/strict';
import { test } from 'node:test';
import { production } from '../ast-test-helpers.mjs';
import { pairAssignments } from '../../src/pages/admin/mockExamBuilder.ts';

const page = production('pages/admin/MockExamReviewAssignments.tsx');
const saveNode = page.nodes.find(
  (node) =>
    page.ts.isArrowFunction(node) &&
    node.getText(page.source).includes('rows = mode'),
);

function fixture(noticeId = 7) {
  const data = {
    updated_at: '2026-11-06T00:00:00Z',
    notice_version: 3,
    examinees: [{ user_id: 2, reviewer: null }],
    candidates: [],
  };
  const calls = [],
    changes = [];
  let resolve, reject;
  const pending = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  const context = {
    noticeId,
    examId: 11,
    data,
    mode: 'peer',
    published: true,
    pairs: [{ left: 2, right: 1, mutual: true }],
    working: { current: false },
    pairAssignments,
    fromAssignments: page.fn('fromAssignments', {}),
    saveNoticeReviewerAssignments: (...args) => {
      calls.push(['notice', ...args]);
      return pending;
    },
    saveReviewerAssignments: (...args) => {
      calls.push(['legacy', ...args]);
      return pending;
    },
    setBusy(value) {
      context.busy = value;
    },
    onBusy() {},
    setError(value) {
      context.error = value;
    },
    setData(value) {
      context.saved = value;
    },
    setPairs(value) {
      context.savedPairs = value;
    },
    setNotice(value) {
      context.message = value;
    },
    onDirty(value) {
      changes.push(value);
    },
    onSaved() {},
  };
  return {
    context,
    calls,
    changes,
    resolve,
    reject,
    save: page.evaluate(saveNode, context),
  };
}

test('notice save carries both versions and allows an admin reviewer without adding an admin examinee', async () => {
  const f = fixture();
  const saving = f.save();
  await f.save();
  assert.equal(f.calls.length, 1);
  assert.deepEqual(f.calls[0], [
    'notice',
    7,
    11,
    f.context.data,
    [{ examinee_user_id: 2, reviewer_user_id: 1 }],
    true,
    'peer',
  ]);
  assert.equal(f.context.working.current, true);
  f.resolve({ ...f.context.data, is_published: true, grading_mode: 'peer' });
  await saving;
  assert.deepEqual(f.changes, [false]);
  assert.equal(f.context.busy, false);
  assert.equal(f.context.working.current, false);
});

test('failed notice save retains selected pairs and dirty state for retry', async () => {
  const f = fixture();
  const pairs = f.context.pairs;
  const saving = f.save();
  f.reject(new Error('conflict'));
  await saving;
  assert.equal(f.context.error, 'conflict');
  assert.equal(f.context.pairs, pairs);
  assert.equal(f.context.saved, undefined);
  assert.deepEqual(f.changes, []);
  assert.equal(f.context.busy, false);
});

test('legacy mock settings continue to use the original API and keep both assignment directions', async () => {
  const f = fixture(undefined);
  f.context.noticeId = undefined;
  const saving = f.save();
  assert.equal(f.calls[0][0], 'legacy');
  assert.equal(f.calls[0][2].length, 2);
  f.resolve({ ...f.context.data, is_published: true });
  await saving;
});
