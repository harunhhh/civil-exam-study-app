import assert from 'node:assert/strict';
import test from 'node:test';
import { parseFirstExamAnswerCsv } from '../../src/utils/firstExamAnswerCsv.ts';

test('parseFirstExamAnswerCsv with Japanese headers', () => {
  const csv = `問題番号,正解番号,解説\n1,3,土質試験の解説\n2,1,締固めの解説\n3,4,`;
  const result = parseFirstExamAnswerCsv(csv);
  assert.equal(result.length, 3);
  assert.deepEqual(result[0], {
    questionNumber: 1,
    correctChoice: 3,
    explanation: '土質試験の解説',
  });
  assert.deepEqual(result[1], {
    questionNumber: 2,
    correctChoice: 1,
    explanation: '締固めの解説',
  });
  assert.deepEqual(result[2], {
    questionNumber: 3,
    correctChoice: 4,
    explanation: undefined,
  });
});

test('parseFirstExamAnswerCsv with English headers', () => {
  const csv = `number,correct_choice\n1,2\n2,4\n`;
  const result = parseFirstExamAnswerCsv(csv);
  assert.equal(result.length, 2);
  assert.equal(result[0].questionNumber, 1);
  assert.equal(result[0].correctChoice, 2);
  assert.equal(result[1].questionNumber, 2);
  assert.equal(result[1].correctChoice, 4);
});

test('parseFirstExamAnswerCsv without headers (2 columns)', () => {
  const csv = `1,3\n2,2\n3,4\n`;
  const result = parseFirstExamAnswerCsv(csv);
  assert.equal(result.length, 3);
  assert.equal(result[0].questionNumber, 1);
  assert.equal(result[0].correctChoice, 3);
  assert.equal(result[1].questionNumber, 2);
  assert.equal(result[1].correctChoice, 2);
  assert.equal(result[2].questionNumber, 3);
  assert.equal(result[2].correctChoice, 4);
});

test('parseFirstExamAnswerCsv single column numbers (1 line 1 answer)', () => {
  const csv = `3\n1\n4\n2\n`;
  const result = parseFirstExamAnswerCsv(csv);
  assert.equal(result.length, 4);
  assert.equal(result[0].questionNumber, 1);
  assert.equal(result[0].correctChoice, 3);
  assert.equal(result[1].questionNumber, 2);
  assert.equal(result[1].correctChoice, 1);
  assert.equal(result[2].questionNumber, 3);
  assert.equal(result[2].correctChoice, 4);
  assert.equal(result[3].questionNumber, 4);
  assert.equal(result[3].correctChoice, 2);
});

test('parseFirstExamAnswerCsv with prefixes like No.1: 3', () => {
  const csv = `No.1: 3\nNo.2: 1\n問3: 4\n`;
  const result = parseFirstExamAnswerCsv(csv);
  assert.equal(result.length, 3);
  assert.equal(result[0].questionNumber, 1);
  assert.equal(result[0].correctChoice, 3);
  assert.equal(result[1].questionNumber, 2);
  assert.equal(result[1].correctChoice, 1);
  assert.equal(result[2].questionNumber, 3);
  assert.equal(result[2].correctChoice, 4);
});

// CSV作成のプロンプト（first-exam-prompt.md）が出力する答えCSV（13列。正解の列名は correct_answer）
const PROMPT_HEADER =
  '"grade","year","number","sub_number","label","correct_answer","alt_answers","underlined","answer_count","key_points","explanation","source","note"';

test('parseFirstExamAnswerCsv reads the answer CSV made by the prompt (correct_answer)', () => {
  const csv = [
    PROMPT_HEADER,
    '"2","2030","1","0","","3","","","1","","（ダミー）解説、カンマ,を含む","ダミー.pdf",""',
    '"2","2030","2","0","","4","2","","1","","","ダミー.pdf","複数正答：2・4"',
  ].join('\n');
  assert.deepEqual(parseFirstExamAnswerCsv(csv), [
    {
      questionNumber: 1,
      correctChoice: 3,
      explanation: '（ダミー）解説、カンマ,を含む',
    },
    { questionNumber: 2, correctChoice: 4, explanation: undefined },
  ]);
});

test('parseFirstExamAnswerCsv reads the prompt CSV without quotes', () => {
  const csv = [
    PROMPT_HEADER.replaceAll('"', ''),
    '1,2030,5,0,,2,,,1,,,ダミー.pdf,',
  ].join('\n');
  assert.deepEqual(parseFirstExamAnswerCsv(csv), [
    { questionNumber: 5, correctChoice: 2, explanation: undefined },
  ]);
});

test('parseFirstExamAnswerCsv does not guess from other columns when the answer column is unknown', () => {
  // 正解の列名が分からないときに、1列目の級（1・2）を正解として読まない
  const csv = 'grade,year,number,unknown_answer\n1,2030,1,3\n2,2030,2,4';
  assert.deepEqual(parseFirstExamAnswerCsv(csv), []);
});
