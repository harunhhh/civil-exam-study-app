import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  changeLabel,
  changeValueLabel,
  jstDay,
  periodLabel,
  periodRange,
} from '../../src/components/studyPeriodModel.ts';

test('日時は日本時間の日付にする', () => {
  assert.equal(jstDay('2026-11-08T15:30:00Z'), '2026-11-09');
  assert.equal(jstDay('2026-11-08T14:59:59Z'), '2026-11-08');
});

test('終わりが0時ちょうど（管理者が日で直した）なら前の日まで、それ以外はその日まで', () => {
  // 2026-11-10 0:00 JST まで ＝ 11/9 まで
  assert.deepEqual(
    periodRange('2026-11-01T00:00:00Z', '2026-11-09T15:00:00Z'),
    { start: '2026-11-01', end: '2026-11-09' },
  );
  // 11/9 10:00 JST に学習中を外した ＝ 11/9 まで
  assert.deepEqual(
    periodRange('2026-11-01T00:00:00Z', '2026-11-09T01:00:00Z'),
    { start: '2026-11-01', end: '2026-11-09' },
  );
  assert.equal(
    periodLabel('2026-11-01T00:00:00Z', null),
    '2026/11/01 〜 学習中',
  );
});

test('変更の記録の項目名', () => {
  assert.equal(changeLabel('start'), '学習中にした');
  assert.equal(changeLabel('exam'), '試験を変えた');
  assert.equal(changeLabel('other'), 'other');
});

test('変更の記録の値は、日時・日付を画面の形にし、それ以外はそのまま出す', () => {
  assert.equal(
    changeValueLabel('2026-11-12T05:36:27.785007+00:00'),
    '2026/11/12 14:36',
  );
  assert.equal(
    changeValueLabel('2026-11-12 05:36:27+00:00'),
    '2026/11/12 14:36',
  );
  assert.equal(changeValueLabel('2026-11-12 05:36:27'), '2026/11/12 14:36');
  assert.equal(changeValueLabel('2026-11-25'), '2026/11/25');
  assert.equal(changeValueLabel('2級 第二次検定'), '2級 第二次検定');
  assert.equal(changeValueLabel('12'), '12');
});
