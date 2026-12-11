import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  collectGradingQuestions,
  filterGradingQuestions,
  gradingQuestionName,
  gradingSourceName,
  feedbackBatch,
  gradingState,
  answerHeading,
  referenceText,
  answerGrade,
  sourceStatus,
  formatGradingDate,
  gradingAttempts,
} from '../../src/pages/admin/mockGradingView.ts';
import { production } from '../ast-test-helpers.mjs';

const makeUnit = (index, correct = true) => ({
  unit_index: index,
  title: '問題12',
  text: 'fixture',
  sub_questions: [],
  images: [],
  answers: [],
  feedback: null,
  model_answer: 'fixture',
  grading_items: [
    {
      kind: 'short_answer',
      answer_log_id: index + 1,
      experience_answer_id: null,
      label: 'イ',
      is_correct: correct,
      reviewed_at: null,
    },
  ],
});
const fixture = () => ({
  sections: [
    {
      attempt_id: 'delivery-am',
      key: 'morning',
      purpose: 'assigned',
      units: [makeUnit(0), makeUnit(4)],
    },
    { attempt_id: 'delivery-pm', key: 'afternoon', units: [makeUnit(0)] },
    {
      attempt_id: 'personal',
      key: 'morning',
      purpose: 'personal',
      units: [makeUnit(0, null)],
    },
  ],
});
test('purpose and part filters never mix assigned and personal attempts, including old missing purpose', () => {
  const all = collectGradingQuestions(fixture());
  assert.equal(filterGradingQuestions(all, 'assigned').length, 3);
  assert.equal(filterGradingQuestions(all, 'personal').length, 1);
  assert.equal(
    filterGradingQuestions(all, 'assigned', 'afternoon')[0].attemptId,
    'delivery-pm',
  );
  assert.equal(gradingQuestionName(all[1]), '第5問');
  assert.equal(all[1].unit.title, '問題12');
  assert.equal(gradingSourceName('personal'), '個人学習');
});
test('sending the displayed scope keeps drafts and pending grades in other scopes untouched', async () => {
  const p = production('pages/admin/MockExamGradingPage.tsx');
  const allQuestions = collectGradingQuestions(fixture());
  const questions = p.variable('questions', {
    allQuestions,
    source: 'assigned',
    currentPart: 'morning',
    filterGradingQuestions,
  });
  const personal = allQuestions.at(-1);
  let sent;
  const c = {
    working: { current: false },
    canWrite: true,
    questions,
    source: 'assigned',
    review: { questions, ...feedbackBatch(questions, {}, 1) },
    reviewDialog: { current: { close: () => {} } },
    examId: 1,
    learnerId: 2,
    drafts: {
      'personal:0': {
        base: personal,
        comment: 'unsent personal feedback',
        grades: {},
      },
    },
    keyOf: p.variable('keyOf', {}),
    gradeKey: p.variable('gradeKey', {}),
    gradingQuestionName,
    gradingSourceName,
    feedbackBatch,
    gradingState,
    answerHeading,
    referenceText,
    answerGrade,
    sourceStatus,
    formatGradingDate,
    gradingAttempts,
    setBusy: () => {},
    setError: () => {},
    setNotice: () => {},
    setLoading: () => {},
    setReload: () => {},
    sendQuestionFeedback: async (_exam, _learner, items) => {
      sent = items;
      return { updated_count: 2, sent_count: 2 };
    },
  };
  c.setDrafts = (update) => {
    c.drafts = update(c.drafts);
  };
  await p.fn('send', c)();
  assert.deepEqual(
    sent.map((item) => [item.attempt_id, item.unit_index]),
    [
      ['delivery-am', 0],
      ['delivery-am', 4],
    ],
  );
  assert.equal(c.drafts['personal:0'].comment, 'unsent personal feedback');
});

test('confirming before send never calls the API and missing grades block the batch', () => {
  const p = production('pages/admin/MockExamGradingPage.tsx');
  const questions = filterGradingQuestions(
    collectGradingQuestions(fixture()),
    'personal',
  );
  let review;
  p.fn('prepareReview', {
    working: { current: false },
    loading: false,
    canWrite: true,
    questions,
    source: 'personal',
    currentPart: '',
    examId: 1,
    drafts: {},
    feedbackBatch,
    setError: () => {},
    setReview: (value) => {
      review = value;
    },
    requestAnimationFrame: (callback) => callback(),
    reviewDialog: { current: { open: false, showModal: () => {} } },
  })();
  assert.equal(review.source, 'personal');
  assert.deepEqual(review.pending, [0]);
  assert.deepEqual(review.items[0].grades, []);
  let calls = 0;
  p.fn('send', {
    working: { current: false },
    review,
    canWrite: true,
    sendQuestionFeedback: () => calls++,
  })();
  assert.equal(calls, 0);
});
test('question states distinguish required grades, drafts, and sent feedback', () => {
  const question = collectGradingQuestions(fixture()).at(-1);
  assert.equal(gradingState(question), '未採点');
  const draft = {
    base: question,
    comment: '',
    grades: { 'short_answer:1': false },
  };
  assert.equal(gradingState(question, draft), '入力済み・未送信');
  assert.equal(
    feedbackBatch([question], { 'personal:0': draft }, 1).items[0].grades[0]
      .is_correct,
    false,
  );
  assert.equal(
    feedbackBatch([question], { 'personal:0': draft }, 1).items[0].comment,
    '',
  );
  question.unit.grading_items[0].is_correct = true;
  assert.equal(gradingState(question), '送信待ち');
  question.unit.feedback = { reviewed_at: '2026-10-30' };
  assert.equal(gradingState(question), '送信済み');
});
test('duplicate labels only bind by exact log identity and labels are not doubled', () => {
  const unit = makeUnit(0);
  unit.grading_items.push({ ...unit.grading_items[0], answer_log_id: 2 });
  unit.answers = [
    { label: 'イ', answer_log_id: 2 },
    { label: 'イ', answer_log_id: 1 },
  ];
  assert.equal(answerGrade(unit, 0).answer_log_id, 2);
  assert.equal(answerGrade(unit, 1).answer_log_id, 1);
  delete unit.answers[0].answer_log_id;
  assert.equal(answerGrade(unit, 0), undefined);
  assert.equal(answerHeading('解答'), '解答');
  assert.equal(answerHeading('イ'), '解答 イ');
  assert.equal(answerHeading('（1）工事名'), '（1）工事名');
  assert.equal(
    referenceText('解答解答：参考\n解答イ：別の参考'),
    '解答：参考\n解答イ：別の参考',
  );
});
test('source status distinguishes never started from unsubmitted and supports old responses', () => {
  const data = fixture();
  assert.equal(sourceStatus(data, 'personal'), '提出済み');
  data.attempt_statuses = [
    { purpose: 'personal', key: 'main', status: 'not_started' },
  ];
  assert.equal(sourceStatus(data, 'personal'), '未受験');
  data.attempt_statuses[0].status = 'in_progress';
  assert.equal(sourceStatus(data, 'personal'), '受験中・未提出');
  data.attempt_statuses[0].status = 'completed';
  assert.equal(sourceStatus(data, 'personal'), '提出済み');
});

test('send failures retain all drafts and the confirmation while releasing the double-submit guard', async () => {
  const p = production('pages/admin/MockExamGradingPage.tsx');
  const questions = filterGradingQuestions(
    collectGradingQuestions(fixture()),
    'assigned',
    'morning',
  );
  const review = { questions, ...feedbackBatch(questions, {}, 1) };
  let calls = 0,
    closed = false,
    cleared = false,
    message = '';
  const working = { current: false };
  const c = {
    working,
    review,
    canWrite: true,
    examId: 1,
    learnerId: 2,
    setBusy: () => {},
    setError: (value) => {
      message = value;
    },
    setNotice: () => {},
    setDrafts: () => {
      cleared = true;
    },
    reviewDialog: {
      current: {
        close: () => {
          closed = true;
        },
      },
    },
    sendQuestionFeedback: async () => {
      calls++;
      throw new Error('競合しました');
    },
  };
  await p.fn('send', c)();
  assert.equal(message, '競合しました');
  assert.equal(closed, false);
  assert.equal(cleared, false);
  assert.equal(working.current, false);
  working.current = true;
  await p.fn('send', c)();
  assert.equal(calls, 1);
});

test('reload does not silently adopt another reviewer judgment into an unsent draft', () => {
  const question = collectGradingQuestions(fixture()).at(-1);
  const draft = {
    base: globalThis.structuredClone(question),
    comment: '未送信コメント',
    grades: {},
  };
  question.unit.grading_items[0].is_correct = true;
  question.unit.grading_items[0].reviewed_at = '2026-10-30T01:00:00Z';
  assert.equal(gradingState(question, draft), '未採点');
  const batch = feedbackBatch([question], { 'personal:0': draft }, 1);
  assert.deepEqual(batch.pending, [0]);
  assert.equal(batch.items[0].comment, '未送信コメント');
});

test('受験日時は日本時間で表示し、同じ受験の問題をまとめる', () => {
  assert.equal(formatGradingDate('2026-10-29T18:00:00Z'), '2026/10/30 03:00');
  assert.equal(formatGradingDate(), '—');
  assert.equal(formatGradingDate('invalid'), '—');
  const data = fixture();
  data.sections[0].started_at = '2026-10-29T18:00:00Z';
  data.sections[0].finished_at = '2026-10-29T19:00:00Z';
  const questions = collectGradingQuestions(data);
  assert.equal(questions[0].startedAt, data.sections[0].started_at);
  assert.equal(questions[0].finishedAt, data.sections[0].finished_at);
  assert.equal(
    gradingAttempts(questions).length,
    new Set(questions.map((q) => q.attemptId)).size,
  );
});
