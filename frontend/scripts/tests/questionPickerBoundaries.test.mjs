import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchQuestions, filterValue } from '../../src/api/questionSearch.ts';
import { production } from '../ast-test-helpers.mjs';

test('all stages queries both APIs and preserves colliding numeric IDs', async (t) => {
  const paths = [];
  t.mock.method(globalThis, 'fetch', async (path) => {
    paths.push(path);
    const first = path.includes('first-question');
    return {
      ok: true,
      json: async () => ({
        items: [{ question_id: 7, exam_type: first ? 'first' : 'second' }],
        total: 1,
        has_more: false,
      }),
    };
  });
  const p = production('components/QuestionLinkPicker.tsx');
  for (const stage of ['all', '']) {
    const queryStage = p.variable('queryStage', {
      stageFilter: filterValue(stage),
    });
    const records = await searchQuestions({ stage: queryStage });
    assert.deepEqual(
      records.map((r) => r.exam_type),
      ['first', 'second'],
    );
  }
  assert.equal(paths.length, 4);
});
test('record cache, missing IDs and selection titles distinguish first and second', () => {
  const p = production('components/QuestionLinkPicker.tsx');
  const first = { question_id: 7, exam_type: 'first', grade: 2 };
  const second = { question_id: 7, exam_type: 'second', grade: 1 };
  const c = { records: [second], selected: [7], firstExamSelected: [7] };
  c.recordKey = p.variable('recordKey', {});
  c.setRecords = (fn) => {
    c.records = fn(c.records);
  };
  assert.equal(p.variable('missingFirstKey', c), '7');
  p.fn('remember', c)([first]);
  assert.equal(c.records.length, 2);
  assert.equal(p.variable('missingFirstKey', c), '');
  assert.equal(p.variable('missingSecondKey', c), '');
  assert.notEqual(c.recordKey(first), c.recordKey(second));
});
