import { workspaceProduction } from '../workspace-test-helpers.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  groupFilterYears,
  filterOptionGroups,
} from '../../src/components/filterOptions.ts';
import React from 'react';
test('令和と平成の境界で分け、重複を除いて新しい年度順に並べる', () => {
  const groups = groupFilterYears([
    2018,
    2019,
    2026,
    1989,
    1988,
    2024,
    2026,
    NaN,
  ]);
  assert.deepEqual(
    groups.map((g) => [g.label, g.options.map((o) => o.value)]),
    [
      ['令和', ['2026', '2024', '2019']],
      ['平成', ['2018', '1989']],
      ['その他の年度', ['1988']],
    ],
  );
  assert.equal(groups[0].options.at(-1).label, '令和1年度（2019）');
  assert.equal(groups[1].options[0].label, '平成30年度（2018）');
  assert.deepEqual(groupFilterYears([]), []);
});
test('元号なら配下全体、年度名・西暦なら一致する年度を検索する', () => {
  const groups = groupFilterYears([2026, 2024, 2018, 2000]);
  assert.equal(filterOptionGroups(groups, '平成')[0].options.length, 2);
  assert.deepEqual(
    filterOptionGroups(groups, ' ２０２４ ')[0].options.map((o) => o.value),
    ['2024'],
  );
  assert.deepEqual(
    filterOptionGroups(groups, '平成３０')[0].options.map((o) => o.value),
    ['2018'],
  );
  assert.deepEqual(filterOptionGroups(groups, '存在しない'), []);
  assert.equal(groups[1].options.length, 2);
});
const page = workspaceProduction('WorkspaceRecordsDialog');
function control(valueName, extra = {}) {
  const node = page.nodes.find(
    (node) =>
      page.ts.isJsxSelfClosingElement(node) &&
      node.tagName.getText(page.source) === 'FilterSelect' &&
      node.attributes.properties.some(
        (attr) =>
          attr.name?.getText(page.source) === 'value' &&
          attr.initializer?.expression?.getText(page.source) === valueName,
      ),
  );
  return page.evaluate(node, {
    React,
    FilterSelect: 'filter-select',
    ALL: 'all',
    recordExamType: 'first',
    recordPeriod: '前期',
    recordGrade: '2',
    recordYear: '',
    recordExplanation: '',
    recordPeriods: ['前期', '後期'],
    filterValue: (value) => (value === 'all' ? '' : value),
    firstPeriods: (grade) => (grade === '1' ? ['A', 'B'] : ['前期', '後期']),
    setRecordExamType() {},
    setRecordPeriod() {},
    setRecordGrade() {},
    setRecordYear() {},
    setRecordExplanation() {},
    records: [],
    firstExamRecords: [],
    groupFilterYears,
    yearChoices: [],
    keepYear() {},
    ...extra,
  });
}
test('試験種別による区分の有効化と、1次以外への切り替え時の解除を維持する', () => {
  assert.equal(
    control('recordPeriod', { recordExamType: 'second' }).props.disabled,
    true,
  );
  assert.equal(
    control('recordPeriod', { recordExamType: 'first' }).props.disabled,
    false,
  );
  let stage = 'first',
    period = '前期';
  const menu = control('recordExamType', {
    setRecordExamType: (v) => {
      stage = v;
    },
    setRecordPeriod: (v) => {
      period = v;
    },
  });
  menu.props.onChange('second');
  assert.equal(stage, 'second');
  assert.equal(period, '');
});
test('級変更で無効な区分だけを解除し、年度は西暦値のまま渡す', () => {
  let period = '前期',
    grade = '2',
    year = '';
  control('recordGrade', {
    setRecordGrade: (v) => {
      grade = v;
    },
    setRecordPeriod: (v) => {
      period = v;
    },
  }).props.onChange('1');
  assert.equal(grade, '1');
  assert.equal(period, '');
  control('recordYear', {
    setRecordYear: (v) => {
      year = v;
    },
  }).props.onChange('2018');
  assert.equal(year, '2018');
  const options = control('recordYear').props.options;
  assert.deepEqual(
    options.map((o) => o.value),
    ['', 'all'],
  );
});
