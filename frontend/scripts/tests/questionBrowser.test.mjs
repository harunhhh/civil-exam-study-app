import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  expandBrowseData,
  getBrowseQuestions,
  saveBrowseMarks,
} from '../../src/api/questionBrowser.ts';
const answer = (id) => ({
  blank_id: id,
  correct_answer: `answer-${id}`,
  alt_answers: [],
  explanation: `explanation-${id}`,
  images: [],
  manual: id === 1,
  wrong: id === 2,
});
const data = {
  total: 1,
  page: 1,
  per_page: 20,
  items: [
    {
      question: {
        question_id: 1,
        grade: 2,
        year: 2025,
        field: '土工',
        text: '共通の文',
        images: [
          { url: 'common', label: null },
          { url: 'sub1', label: null, sub_question_number: 1 },
          { url: 'sub2', label: null, sub_question_number: 2 },
        ],
        sub_questions: [
          { number: 1, text: '小問1{{イ}}' },
          { number: 2, text: '小問2{{ロ}}' },
        ],
        blanks: [
          { blank_id: 1, label: 'イ', sub_question_number: 1, choices: null },
          { blank_id: 2, label: 'ロ', sub_question_number: 2, choices: null },
        ],
      },
      answers: [answer(1), answer(2)],
    },
  ],
};
test('browse uses the same subquestion units and keeps answers, images and independent marks', () => {
  const expanded = expandBrowseData(data);
  assert.equal(expanded.items.length, 2);
  assert.deepEqual(
    expanded.items.map((x) => x.answers.map((a) => a.blank_id)),
    [[1], [2]],
  );
  assert.deepEqual(
    expanded.items[0].question.images.map((x) => x.url),
    ['common', 'sub1'],
  );
  assert.deepEqual(
    expanded.items[1].question.images.map((x) => x.url),
    ['common', 'sub2'],
  );
  assert(expanded.items[0].answers[0].manual);
  assert(!expanded.items[0].answers[0].wrong);
  assert(expanded.items[1].answers[0].wrong);
  assert(!expanded.items[1].answers[0].manual);
  assert.equal(expanded.items[0].answers[0].explanation, 'explanation-1');
  assert.equal(data.items.length, 1);
});
test('browse sends GET filters and pagination without logging an answer', async (t) => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    requests.push({ path, options });
    return { ok: true, json: async () => data };
  });
  await getBrowseQuestions('grade=2&mode=field&field=土工', 2);
  assert.equal(requests.length, 1);
  const url = new globalThis.URL(requests[0].path, 'http://test');
  assert.equal(url.pathname, '/api/me/question-browser');
  assert.equal(url.searchParams.get('field'), '土工');
  assert.equal(url.searchParams.get('page'), '2');
  assert.equal(url.searchParams.get('mode'), null);
  assert.equal(requests[0].options.body, undefined);
});
test('manual and wrong dismissal requests do not overwrite the other color', async (t) => {
  const bodies = [];
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    bodies.push(JSON.parse(options.body));
    return {
      ok: true,
      json: async () => ({ 1: { manual: true, wrong: false } }),
    };
  });
  await saveBrowseMarks([1], { manual: true });
  await saveBrowseMarks([1], { clear_wrong: true });
  assert.deepEqual(bodies, [
    { blank_ids: [1], manual: true },
    { blank_ids: [1], clear_wrong: true },
  ]);
});
