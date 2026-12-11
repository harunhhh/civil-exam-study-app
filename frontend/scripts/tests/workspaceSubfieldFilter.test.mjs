import { workspaceProduction } from '../workspace-test-helpers.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';

const page = workspaceProduction('WorkspaceRecordsDialog');
const base = {
  examTypeFilter: '',
  periodFilter: '',
  gradeFilter: '',
  yearFilter: '',
  fieldFilter: '',
  subfieldFilter: '',
  explanationFilter: '',
  recordQuery: '',
  formatEraYear: (year) => String(year),
};
const rows = [
  { field_id: 1, subfield_id: 11 },
  { field_id: 1, subfield_id: 12 },
  { field_id: 2, subfield_id: 21 },
  { field_id: 1, subfield_id: null },
  { field_id: null, subfield_id: null },
].map((classification, index) => ({
  ...classification,
  grade: 2,
  year: 2024,
  number: index + 1,
  text: '確認用の問題',
  blanks: [],
}));

test('一次・二次とも大分類／小分類と未分類を同じ条件で絞る', () => {
  for (const [filters, expected] of [
    [{}, [1, 2, 3, 4, 5]],
    [{ subfieldFilter: '11' }, [1]],
    [{ fieldFilter: '1' }, [1, 2, 4]],
    [{ fieldFilter: '1', subfieldFilter: '12' }, [2]],
    [{ fieldFilter: '2', subfieldFilter: '11' }, []],
    [{ subfieldFilter: 'unclassified' }, [4, 5]],
    [{ fieldFilter: 'unclassified' }, [5]],
  ]) {
    for (const name of ['matchesRecord', 'matchesFirstExam']) {
      const matches = page.variable(name, { ...base, ...filters });
      assert.deepEqual(
        rows.filter(matches).map((row) => row.number),
        expected,
      );
    }
  }
});

test('小分類を選んでも、級・年度・試験種別などの条件は維持する', () => {
  for (const [filters, name] of [
    [{ gradeFilter: '1' }, 'matchesRecord'],
    [{ yearFilter: '2025' }, 'matchesFirstExam'],
    [{ examTypeFilter: 'first' }, 'matchesRecord'],
    [{ examTypeFilter: 'second' }, 'matchesFirstExam'],
    [{ explanationFilter: 'yes' }, 'matchesRecord'],
    [{ recordQuery: '一致しない文' }, 'matchesFirstExam'],
  ]) {
    const matches = page.variable(name, {
      ...base,
      subfieldFilter: '11',
      ...filters,
    });
    assert.equal(rows.some(matches), false);
  }
});

test('階層メニューから親子のIDを一緒に渡し、別の親を選ぶと旧小分類を持ち越さない', () => {
  const node = page.nodes.find(
    (node) =>
      page.ts.isJsxSelfClosingElement(node) &&
      node.tagName.getText(page.source) === 'ClassificationFilter',
  );
  let field = '1',
    subfield = '11';
  const component = page.evaluate(node, {
    React,
    ClassificationFilter: 'classification-filter',
    metadata: { fields: [], subfields: [] },
    recordField: field,
    recordSubfield: subfield,
    busy: '',
    metadataError: '',
    setRecordField: (value) => {
      field = value;
    },
    setRecordSubfield: (value) => {
      subfield = value;
    },
  });
  component.props.onChange({ field: '2', subfield: 'all' });
  assert.equal(field, '2');
  assert.equal(subfield, 'all');
  component.props.onChange({ field: '2', subfield: '21' });
  assert.equal(field, '2');
  assert.equal(subfield, '21');
});

test('小分類だけを指定したときも一覧を表示できる', () => {
  assert.equal(
    page.variable('hasRecordFilter', {
      recordExamType: '',
      recordPeriod: '',
      recordQuery: '',
      recordGrade: '',
      recordYear: '',
      recordField: '',
      recordSubfield: '11',
      recordExplanation: '',
    }),
    true,
  );
});
