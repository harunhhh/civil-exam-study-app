import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gradeNameMismatch } from '../../src/pages/admin/examDatesPreview.ts';

test('試験名の級と対象の級が同じ、または名前に級がないときは何も出さない', () => {
  assert.equal(gradeNameMismatch('2級 第二次検定', '2'), '');
  assert.equal(gradeNameMismatch('第二次検定', null), '');
  assert.equal(gradeNameMismatch('1級・2級 合同模試', null), '');
});

test('名前は1級なのに共通・2級のときは、集計される級を説明する（全角の数字も）', () => {
  assert.match(gradeNameMismatch('１級 第一次検定', null), /1級・2級の両方/);
  assert.match(gradeNameMismatch('1級 第一次検定', '2'), /2級の学習を集計/);
});
