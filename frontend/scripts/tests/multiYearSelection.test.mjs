import assert from 'node:assert/strict';
import { test } from 'node:test';
import React, { useId, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { production } from '../ast-test-helpers.mjs';
import {
  filterOptionGroups,
  groupFilterYears,
} from '../../src/components/filterOptions.ts';

const mockFilterPopover = ({ label, valueLabel, searchLabel, children }) =>
  React.createElement(
    'div',
    { className: 'dialog-field classification-filter' },
    React.createElement('span', null, label),
    React.createElement(
      'button',
      { type: 'button', className: 'classification-trigger' },
      React.createElement('span', null, valueLabel),
    ),
    React.createElement(
      'div',
      {
        className: 'classification-popup',
        role: 'dialog',
        'aria-label': `${label}を選ぶ`,
      },
      React.createElement('strong', null, `${label}を選ぶ`),
      searchLabel ? React.createElement('label', null, searchLabel) : null,
      children({ query: '', close: () => {} }),
    ),
  );

test('YearMultiSelect は元のポップオーバーUIでクイック選択と複数年度をレンダリングする', () => {
  const source = production('components/YearMultiSelect.tsx');
  const Component = source.fn('YearMultiSelect', {
    React,
    useId,
    useState,
    FilterPopover: mockFilterPopover,
    filterOptionGroups,
    groupFilterYears,
    formatEraYear: (y) => `令和${y - 2018}年`,
  });

  const html = renderToStaticMarkup(
    React.createElement(Component, {
      years: [2024, 2023, 2022, 2021, 2020],
      selectedYears: [2024, 2022],
      onChange: () => {},
      label: '学ぶ年度',
    }),
  );

  assert.ok(html.includes('学ぶ年度を選ぶ'));
  assert.ok(html.includes('年度・西暦で検索'));
  assert.ok(html.includes('ーーー'));
  assert.ok(html.includes('すべての年度'));
  assert.ok(html.includes('過去3年分'));
  assert.ok(html.includes('過去5年分'));
  assert.ok(html.includes('全選択'));
  assert.ok(html.includes('クリア'));
  assert.ok(html.includes('2年度選択中'));
  assert.ok(html.includes('令和6年度（2024）'));
  assert.ok(html.includes('令和4年度（2022）'));
});

test('YearMultiSelect は選択がないときに全年度から出題と表示する', () => {
  const source = production('components/YearMultiSelect.tsx');
  const Component = source.fn('YearMultiSelect', {
    React,
    useId,
    useState,
    FilterPopover: mockFilterPopover,
    filterOptionGroups,
    groupFilterYears,
    formatEraYear: (y) => `令和${y - 2018}年`,
  });

  const html = renderToStaticMarkup(
    React.createElement(Component, {
      years: [2024, 2023, 2022],
      selectedYears: [],
      onChange: () => {},
    }),
  );

  assert.ok(html.includes('全年度から出題'));
});

import {
  filterEditQuestions,
  isYearMatched,
} from '../../src/pages/admin/questionEditPreview.ts';

test('filterEditQuestions は過去3年分・過去5年分の絞り込みを正しく行う', () => {
  assert.equal(typeof isYearMatched, 'function');
  const questions = [
    {
      id: 1,
      grade: '2',
      year: '2024',
      field: '土工',
      deletedAt: null,
      blanks: [],
    },
    {
      id: 2,
      grade: '2',
      year: '2023',
      field: '土工',
      deletedAt: null,
      blanks: [],
    },
    {
      id: 3,
      grade: '2',
      year: '2022',
      field: '土工',
      deletedAt: null,
      blanks: [],
    },
    {
      id: 4,
      grade: '2',
      year: '2021',
      field: '土工',
      deletedAt: null,
      blanks: [],
    },
    {
      id: 5,
      grade: '2',
      year: '2020',
      field: '土工',
      deletedAt: null,
      blanks: [],
    },
  ];

  // 過去3年（2024, 2023, 2022）
  const past3 = filterEditQuestions(questions, {
    grade: 'all',
    year: 'past_3',
    field: 'all',
    deletedOnly: false,
    missingOnly: false,
  });
  assert.deepEqual(
    past3.map((q) => q.year),
    ['2024', '2023', '2022'],
  );

  // 過去5年（2024, 2023, 2022, 2021, 2020）
  const past5 = filterEditQuestions(questions, {
    grade: 'all',
    year: 'past_5',
    field: 'all',
    deletedOnly: false,
    missingOnly: false,
  });
  assert.deepEqual(
    past5.map((q) => q.year),
    ['2024', '2023', '2022', '2021', '2020'],
  );

  // 単一年度指定（2023）
  const single = filterEditQuestions(questions, {
    grade: 'all',
    year: '2023',
    field: 'all',
    deletedOnly: false,
    missingOnly: false,
  });
  assert.deepEqual(
    single.map((q) => q.year),
    ['2023'],
  );
});
