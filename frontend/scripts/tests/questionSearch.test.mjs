import assert from 'node:assert/strict';
import { test } from 'node:test';
import { URLSearchParams } from 'node:url';
import {
  ALL,
  explanationValue,
  filterValue,
  firstPeriods,
  questionQuery,
} from '../../src/api/questionSearch.ts';

test('指定した条件だけをサーバーへ送る', () => {
  const query = new URLSearchParams(
    questionQuery(
      {
        stage: '2',
        grade: '1',
        year: '2024',
        fieldId: '',
        explanation: 'no',
        keyword: '  盛土 ',
        questionTypes: ['fill_in', 'short_answer'],
      },
      3,
    ),
  );
  assert.equal(query.get('page'), '3');
  assert.equal(query.get('grade'), '1');
  assert.equal(query.get('year'), '2024');
  assert.equal(query.has('field_id'), false);
  assert.equal(query.get('has_explanation'), 'false');
  assert.equal(query.get('q'), '盛土');
  assert.deepEqual(query.getAll('question_type'), ['fill_in', 'short_answer']);
  assert.equal(query.get('per_page'), '100');
});

test('1次は件数指定なしで、IDの指定を並べて送る', () => {
  const query = new URLSearchParams(
    questionQuery({ stage: '1', ids: [5, 2], explanation: 'yes' }, 1),
  );
  assert.deepEqual(query.getAll('ids'), ['5', '2']);
  assert.equal(query.get('has_explanation'), 'true');
  assert.equal(query.has('per_page'), false);
  assert.equal(query.has('q'), false);
});

test('「すべての〇〇」は絞り込みなし、「ーーー」（選択なし）は空のまま', () => {
  assert.equal(filterValue(ALL), '');
  assert.equal(filterValue(''), '');
  assert.equal(filterValue('2024'), '2024');
  assert.equal(explanationValue(ALL), '');
  assert.equal(explanationValue('yes'), 'yes');
  assert.equal(explanationValue('no'), 'no');
  assert.equal(explanationValue(''), '');
});

test('1次の区分は、1級はA・B、2級は前期・後期で、1次のときだけ送る', () => {
  assert.deepEqual(firstPeriods('1'), ['A', 'B']);
  assert.deepEqual(firstPeriods('2'), ['前期', '後期']);
  assert.equal(
    new URLSearchParams(questionQuery({ stage: '1', period: 'A' }, 1)).get(
      'period',
    ),
    'A',
  );
  assert.equal(
    new URLSearchParams(questionQuery({ stage: '2', period: 'A' }, 1)).has(
      'period',
    ),
    false,
  );
});
