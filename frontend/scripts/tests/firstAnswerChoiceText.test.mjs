import { workspaceProduction } from '../workspace-test-helpers.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
const source = workspaceProduction('WorkspaceRecordsDialog');
const firstExamAnswer = source.fn('firstExamAnswer', {});
const candidateFromFirstExam = source.fn('candidateFromFirstExam', {
  firstExamAnswer,
  firstExamImagePaths: () => [],
});
const preparePreview = source.fn('preparePreview', {
  firstExamAnswer,
  formatForBlank: () => 'choice',
});
const item = {
  id: 1,
  grade: 2,
  year: 2026,
  number: 1,
  text: '確認用',
  correct_choice: 3,
  alt_choices: '4,3,4',
  choice_1: '選択肢その一',
  choice_2: '選択肢その二',
  choice_3: '正答の文章\n続き',
  choice_4: '別解の文章',
  explanation: '解説',
  image_file: null,
};

test('一次の正答と別解は番号と選択肢の文章を表示する', () => {
  const before = { ...item };
  const candidate = candidateFromFirstExam(item);
  assert.equal(
    candidate.question.blanks[0].correct_answer,
    `3. ${item.choice_3}`,
  );
  assert.deepEqual(candidate.question.blanks[0].alt_answers, [
    `4. ${item.choice_4}`,
  ]);
  assert.equal(candidate.first_exam.correct_choice, 3);
  assert.equal(candidate.first_exam.alt_choices, '4,3,4');
  assert.deepEqual(item, before);
});

test('番号を保持した古い下書きも、プレビュー時に現在の選択肢の文章へ直す', () => {
  const candidate = candidateFromFirstExam(item);
  candidate.question.blanks[0].correct_answer = '3';
  candidate.question.blanks[0].alt_answers = ['4'];
  candidate.first_exam = {
    ...item,
    choice_3: '編集後の正答',
    choice_4: '編集後の別解',
  };
  const preview = preparePreview(candidate);
  assert.equal(preview.question.blanks[0].correct_answer, '3. 編集後の正答');
  assert.deepEqual(preview.question.blanks[0].alt_answers, ['4. 編集後の別解']);
  assert.equal(preview.question.blanks[0].choices[2], '編集後の正答');
  assert.equal(candidate.question.blanks[0].correct_answer, '3');
});

test('全正答番号に対応し、不正な別解を表示しない。二次の文章は保持する', () => {
  for (const correct_choice of [1, 2, 3, 4]) {
    const answer = firstExamAnswer({
      ...item,
      correct_choice,
      alt_choices: '0,5,x',
    });
    assert.equal(
      answer.correct_answer,
      `${correct_choice}. ${item[`choice_${correct_choice}`]}`,
    );
    assert.deepEqual(answer.alt_answers, []);
  }
  const candidate = candidateFromFirstExam(item);
  delete candidate.first_exam;
  candidate.question.blanks[0].correct_answer = '二次の解答文';
  assert.equal(
    preparePreview(candidate).question.blanks[0].correct_answer,
    '二次の解答文',
  );
});

test('画像だけの一次問題でも正答・別解の番号を表示する', () => {
  const answer = firstExamAnswer({
    ...item,
    choice_1: '',
    choice_2: '',
    choice_3: '',
    choice_4: '',
  });
  assert.equal(answer.correct_answer, '3');
  assert.deepEqual(answer.alt_answers, ['4']);
  assert.deepEqual(answer.choices, ['', '', '', '']);
});
