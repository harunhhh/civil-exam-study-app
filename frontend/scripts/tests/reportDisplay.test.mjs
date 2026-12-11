import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  reportDisplay,
  reportTarget,
  reportTargetTitle,
  reportPreviewCandidate,
  reportsForSub,
} from '../../src/pages/admin/reportDisplay.ts';

const candidate = {
  key: 'db:42',
  expected_id: 42,
  attachments: [],
  explanations: { イ: '解説1', ロ: '解説2', ハ: '解説3' },
  question: {
    text: '共通の前文',
    sub_questions: [
      { number: 1, text: '小問1' },
      { number: 2, text: '小問2' },
    ],
    blanks: [
      { label: 'イ', sub_question_number: 1 },
      { label: 'ロ', sub_question_number: 2 },
      { label: 'ハ', sub_question_number: 2 },
    ],
  },
};
const body = '[空欄 ロ] [報告項目：問題文・解説]\n修正してください';

test('report marker identifies the exact subquestion and strips metadata from detail', () => {
  assert.deepEqual(reportTarget(body, candidate.question), {
    label: 'ロ',
    subNumber: 2,
  });
  assert.equal(reportTargetTitle(body, candidate.question), '小問2（ロ）');
  assert.equal(reportDisplay(body).detail, '修正してください');
});
test('preview isolates the reported subquestion and retains the original for saving', () => {
  const before = JSON.parse(JSON.stringify(candidate));
  const preview = reportPreviewCandidate(candidate, body);
  assert.deepEqual(preview.question.sub_questions, [
    { number: 2, text: '小問2' },
  ]);
  assert.deepEqual(
    preview.question.blanks.map((blank) => blank.label),
    ['ロ', 'ハ'],
  );
  assert.equal(preview.question.text, '共通の前文');
  assert.deepEqual(candidate, before);
});
test('missing and obsolete report markers do not silently target the first subquestion', () => {
  for (const content of ['古い報告', '[空欄 ニ] 存在しない記号']) {
    assert.equal(reportTarget(content, candidate.question), null);
    assert.equal(
      reportTargetTitle(content, candidate.question),
      '対象小問の指定なし',
    );
    assert.equal(reportPreviewCandidate(candidate, content), candidate);
  }
});
test('editor reports exclude resolved reports and reports for other subquestions/questions', () => {
  const reports = [
    { question_id: 42, content: body, status: 'open' },
    { question_id: 42, content: body, status: 'resolved' },
    { question_id: 42, content: '[空欄 イ] 別の小問', status: 'open' },
    { question_id: 43, content: body, status: 'open' },
  ];
  assert.deepEqual(reportsForSub(reports, 42, candidate.question, 2), [
    reports[0],
  ]);
});
