import assert from 'node:assert/strict';
import { test } from 'node:test';
import { positiveId } from '../../src/pages/admin/mockExamTarget.ts';

test('URL の試験・学習者の ID は 1 以上の整数だけを使い、未指定や 0 は null', () => {
  assert.equal(positiveId('12'), 12);
  for (const value of [null, '', '0', '-1', '1.5', 'abc'])
    assert.equal(positiveId(value), null, String(value));
});
