import assert from 'node:assert/strict';
import { test } from 'node:test';
import { production } from '../ast-test-helpers.mjs';
import { appendAnnouncementQuestions } from '../../src/components/announcementSelection.ts';

const question = {
  question_id: 1,
  exam_type: 'second',
  grade: 2,
  question_type: 'fill_in',
  sub_questions: [
    { sub_question_id: 101, number: 1, text: '小問1' },
    { sub_question_id: 102, number: 2, text: '小問2' },
  ],
};

function picker(selected = [], selections = []) {
  const context = {
    selected,
    questionSelections: selections,
    stage: '2',
    records: [question],
    appendAnnouncementQuestions,
    remember(rows) {
      context.records = [
        ...context.records.filter(
          (record) =>
            !rows.some((row) => row.question_id === record.question_id),
        ),
        ...rows,
      ];
    },
    onFirstExamChange() {},
    onMockChange() {},
    setError(error) {
      context.error = error;
    },
    onChange(ids) {
      context.selected = ids;
      context.questionSelections = context.questionSelections.filter((s) =>
        ids.includes(s.question_id),
      );
    },
    onQuestionSelectionsChange(value) {
      context.questionSelections = value;
    },
  };
  const page = production('components/QuestionLinkPicker.tsx');
  context.chooseQuestions = page.fn('chooseQuestions', context);
  return { context, toggle: page.fn('toggleSubQuestion', context) };
}

test('小問の追加・解除は安定したIDを保持し、最後の解除で親の選択も外す', () => {
  const { context, toggle } = picker();
  toggle(question, 102);
  assert.deepEqual(context.selected, [1]);
  assert.deepEqual(context.questionSelections, [
    { question_id: 1, sub_question_ids: [102] },
  ]);
  toggle(question, 101);
  assert.deepEqual(context.questionSelections[0].sub_question_ids, [102, 101]);
  toggle(question, 102);
  assert.deepEqual(context.questionSelections[0].sub_question_ids, [101]);
  toggle(question, 101);
  assert.deepEqual(context.selected, []);
  assert.deepEqual(context.questionSelections, []);
});

test('大問全体から一部を外せる。他の大問を追加しても既存の小問指定を広げない', () => {
  const { context, toggle } = picker([1]);
  toggle(question, 102);
  assert.deepEqual(context.questionSelections, [
    { question_id: 1, sub_question_ids: [101] },
  ]);
  const other = { ...question, question_id: 2 };
  assert.equal(context.chooseQuestions([other]), true);
  assert.deepEqual(context.selected, [1, 2]);
  assert.deepEqual(context.questionSelections, [
    { question_id: 1, sub_question_ids: [101] },
  ]);
  assert.equal(context.chooseQuestions([question]), true);
  assert.deepEqual(context.questionSelections, []);
});

test('級が違う小問を追加できない場合、保存済みの選択を保持する', () => {
  const original = [{ question_id: 1, sub_question_ids: [102] }];
  const { context, toggle } = picker([1], original);
  toggle({ ...question, question_id: 3, grade: 1 }, 103);
  assert.deepEqual(context.selected, [1]);
  assert.deepEqual(context.questionSelections, original);
  assert.ok(context.error);
});

test('編集初期値は小問IDと1次/2次の別を保持し、旧形式の単一模試リンクも読める', () => {
  const editableNotice = production('pages/admin/A09AnnouncementsPage.tsx').fn(
    'editableNotice',
    {},
  );
  const draft = editableNotice({
    title: '件名',
    content: '本文\n2行目',
    target_audience: 'learners',
    question_ids: [1],
    question_selections: [{ question_id: 1, sub_question_ids: [102] }],
    starts_at: null,
    expires_at: null,
  });
  assert.deepEqual(draft.question_ids, [1]);
  assert.deepEqual(draft.question_selections, [
    { question_id: 1, sub_question_ids: [102] },
  ]);
  assert.deepEqual(draft.first_exam_question_ids, []);
  assert.equal(draft.content, '本文\n2行目');
  assert.deepEqual(
    editableNotice({
      ...draft,
      question_ids: [],
      mock_exam_id: 8,
      mock_exam_ids: undefined,
    }).mock_exam_ids,
    [8],
  );
});

test('小問選択ウィンドウのclose/Escで親の編集中データを破棄しない', () => {
  const page = production('pages/admin/A09AnnouncementsPage.tsx');
  const dialog = page.nodes.find(
    (node) =>
      page.ts.isJsxOpeningElement(node) &&
      node.tagName.getText(page.source) === 'Dialog' &&
      node.attributes.properties.some(
        (p) =>
          p.name?.getText(page.source) === 'aria-labelledby' &&
          p.initializer?.text === 'notice-period-title',
      ),
  );
  const edits = [];
  let confirmations = 0;
  const context = {
    setEditing: (value) => edits.push(value),
    operation: { current: false },
    periodDirty: true,
    window: {
      confirm: () => {
        confirmations++;
        return false;
      },
    },
  };
  const handler = (name) =>
    page.evaluate(
      dialog.attributes.properties.find(
        (p) => p.name?.getText(page.source) === name,
      ).initializer.expression,
      context,
    );
  const parent = {},
    child = {};
  let prevented = false;
  const event = {
    target: child,
    currentTarget: parent,
    preventDefault() {
      prevented = true;
    },
  };
  handler('onClose')(event);
  handler('onCancel')(event);
  assert.deepEqual(edits, []);
  assert.equal(confirmations, 0);
  assert.equal(prevented, false);
  handler('onCancel')({ ...event, target: parent });
  assert.equal(confirmations, 1);
  assert.equal(prevented, true);
  handler('onClose')({ ...event, target: parent });
  assert.deepEqual(edits, [null]);
});
