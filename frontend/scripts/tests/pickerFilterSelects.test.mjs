import assert from 'node:assert/strict';
import { test } from 'node:test';
import { production } from '../ast-test-helpers.mjs';
import {
  classificationConditions,
  questionQuery,
} from '../../src/api/questionSearch.ts';

// 模擬試験・お知らせの「問題を選ぶ」の絞り込みが、問題編集と同じ FilterSelect・分類メニューを使っているか
const pickers = {
  mock: production('pages/admin/MockExamQuestionPicker.tsx'),
  notice: production('components/QuestionLinkPicker.tsx'),
};

function filterSelects(page) {
  return page.nodes.filter(
    (node) =>
      page.ts.isJsxSelfClosingElement(node) &&
      node.tagName.getText(page.source) === 'FilterSelect',
  );
}
function attribute(page, node, name) {
  return node.attributes.properties.find(
    (attr) => attr.name?.getText(page.source) === name,
  );
}
function label(page, node) {
  return attribute(page, node, 'label').initializer.text;
}
function byLabel(page, name) {
  return filterSelects(page).find((node) => label(page, node) === name);
}

test('絞り込みの欄を FilterSelect にし、並び順を変えない', () => {
  assert.deepEqual(
    filterSelects(pickers.mock).map((node) => label(pickers.mock, node)),
    ['問題の種類', '年度', '区分', '解説'],
  );
  assert.deepEqual(
    filterSelects(pickers.notice).map((node) => label(pickers.notice, node)),
    ['選ぶもの', '級', '試験区分', '区分', '年度', '解説'],
  );
});

test('分類は問題編集と同じ分類メニューで、大分類・小分類を選ぶ', () => {
  for (const page of Object.values(pickers)) {
    const menus = page.nodes.filter(
      (node) =>
        page.ts.isJsxSelfClosingElement(node) &&
        node.tagName.getText(page.source) === 'ClassificationFilter',
    );
    assert.equal(menus.length, 1);
    assert.equal(
      attribute(page, menus[0], 'subfields').initializer.expression.getText(
        page.source,
      ),
      'subfields',
    );
  }
});

test('分類メニューの値を検索の条件にする', () => {
  const query = (field, subfield) =>
    questionQuery(
      { stage: '2', ...classificationConditions({ field, subfield }) },
      1,
    );
  assert.match(query('3', 'all'), /field_id=3/);
  assert.doesNotMatch(query('3', 'all'), /subfield_id|no_/);
  assert.match(query('3', '12'), /field_id=3&subfield_id=12/);
  assert.match(query('3', 'unclassified'), /field_id=3&no_subfield=true/);
  assert.match(query('unclassified', ''), /no_field=true/);
  assert.doesNotMatch(query('unclassified', ''), /field_id/);
  assert.match(query('all', 'unclassified'), /no_subfield=true/);
  assert.doesNotMatch(query('all', 'unclassified'), /field_id/);
  // すべての分類（all・all）と選択なし（ーーー）は絞り込まない
  for (const [field, subfield] of [
    ['all', 'all'],
    ['', ''],
  ])
    assert.doesNotMatch(query(field, subfield), /field|no_/);
});

test('1次の模擬試験では経験記述の選択肢を出さない', () => {
  const page = pickers.mock;
  const options = attribute(page, byLabel(page, '問題の種類'), 'options')
    .initializer.expression;
  const values = (stage) =>
    page.evaluate(options, { stage }).map((option) => option.value);
  assert.deepEqual(values('1'), ['question']);
  assert.deepEqual(values('2'), [
    'question',
    'registered-experience',
    'experience',
  ]);
});

test('年度は元号ごとにまとめ、内部の値は西暦のまま', async () => {
  const { groupFilterYears } =
    await import('../../src/components/filterOptions.ts');
  for (const page of Object.values(pickers)) {
    const groups = attribute(page, byLabel(page, '年度'), 'groups').initializer
      .expression;
    const result = page.evaluate(groups, {
      groupFilterYears,
      years: [2018, 2025, 2019],
    });
    assert.deepEqual(
      result.map((group) => [
        group.label,
        group.options.map((option) => option.value),
      ]),
      [
        ['令和', ['2025', '2019']],
        ['平成', ['2018']],
      ],
    );
  }
});
