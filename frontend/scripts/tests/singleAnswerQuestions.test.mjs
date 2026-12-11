import assert from 'node:assert/strict';
import { test } from 'node:test';
import { singleAnswerQuestions } from '../../src/pages/learner/singleAnswerQuestions.ts';

// 架空の問題：小問1に（イ）（ロ）、小問2は（イ）だけ、小問3は説明だけ、小問4に（ハ）
const question = {
  question_id: 1,
  grade: 2,
  year: 2019,
  field: '架空分野',
  text: '架空の前文',
  diagram: false,
  sub_questions: [
    { number: 1, text: '架空{{イ}}と{{ロ}}' },
    { number: 2, text: '架空{{イ}}だけ' },
    { number: 3, text: '架空の説明だけ' },
    { number: 4, text: '架空{{ハ}}' },
  ],
  images: [
    { label: null, url: '/common', sub_question_number: null },
    { label: null, url: '/sub2', sub_question_number: 2 },
  ],
  blanks: [
    { blank_id: 11, label: 'イ', choices: null, sub_question_number: 1 },
    { blank_id: 12, label: 'ロ', choices: null, sub_question_number: 1 },
    { blank_id: 13, label: 'ハ', choices: null, sub_question_number: 4 },
  ],
};

test('one question per subquestion, with all its blanks answered together', () => {
  const units = singleAnswerQuestions([question]);
  assert.deepEqual(
    units.map((unit) => [
      unit.sub_questions.map((sub) => sub.number),
      unit.blanks.map((blank) => blank.label),
    ]),
    [
      [[1], ['イ', 'ロ']],
      // 前の小問と同じ記号だけの小問も、1問として出す
      [[2], ['イ']],
      // 説明だけの小問3は出さない
      [[4], ['ハ']],
    ],
  );
  assert.deepEqual(
    units[1].images.map((image) => image.url),
    ['/common', '/sub2'],
  );
});

test('blanks outside any subquestion become one whole-question item', () => {
  const [unit] = singleAnswerQuestions([
    {
      ...question,
      sub_questions: [],
      blanks: [
        {
          blank_id: 21,
          label: '解答',
          choices: null,
          sub_question_number: null,
        },
        { blank_id: 22, label: 'イ', choices: null, sub_question_number: 9 },
      ],
    },
  ]);
  assert.deepEqual(
    unit.blanks.map((blank) => blank.blank_id),
    [21, 22],
  );
});

test('choices inside short_answer question are recognized on unit blanks', () => {
  const mixed = {
    ...question,
    question_type: 'short_answer',
    sub_questions: [
      { number: 1, text: '小問1 {{イ}}' },
      { number: 4, text: '小問4 {{記述}}' },
    ],
    blanks: [
      {
        blank_id: 31,
        label: 'イ',
        choices: ['正解', '不正解'],
        sub_question_number: 1,
      },
      { blank_id: 32, label: '記述', choices: null, sub_question_number: 4 },
    ],
  };
  const [sub1, sub4] = singleAnswerQuestions([mixed]);
  assert.equal(
    sub1.blanks.some((b) => b.choices && b.choices.length > 0),
    true,
  );
  assert.equal(
    sub4.blanks.some((b) => b.choices && b.choices.length > 0),
    false,
  );
});
