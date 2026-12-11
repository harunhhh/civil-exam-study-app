import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  defaultSections,
  resizeItems,
  validateSections,
  assignReviewer,
} from '../../src/pages/admin/mockExamBuilder.ts';

test('各試験区分の指定された初期時間を使い、午前と午後を独立させる', () => {
  assert.deepEqual(
    defaultSections('1', '1').map((part) => [
      part.key,
      part.time_limit_minutes,
    ]),
    [
      ['morning', 150],
      ['afternoon', 120],
    ],
  );
  assert.equal(defaultSections('2', '1')[0].time_limit_minutes, 130);
  assert.equal(defaultSections('1', '2')[0].time_limit_minutes, 165);
  assert.equal(defaultSections('2', '2')[0].time_limit_minutes, 135);
  const a = defaultSections('1', '1');
  a[0].items.push({ question_id: 9, experience_format_id: null });
  assert.equal(a[1].items.length, 1);
  assert.equal(defaultSections('1', '1')[0].items.length, 1);
});
test('問題数の増減は他の出題枠を保持し、追加した枠を未選択にする', () => {
  const item = { question_id: 8, experience_format_id: null };
  const source = [item];
  assert.deepEqual(resizeItems(source, 3), [item, null, null]);
  assert.deepEqual(source, [item]);
  assert.equal(resizeItems(source, 100).length, 100);
  assert.deepEqual(resizeItems([item, null], 1), [item]);
});
test('未選択・重複・小数時間を拒否し、経験記述と既存問題を混在できる', () => {
  const section = defaultSections('2', '2')[0];
  assert.match(validateSections([section]), /未選択/);
  section.items = [
    { question_id: 1, experience_format_id: null },
    { question_id: null, experience_format_id: 1 },
  ];
  assert.equal(validateSections([section]), '');
  assert.match(
    validateSections([{ ...section, time_limit_minutes: 2.5 }]),
    /整数/,
  );
  assert.match(
    validateSections([
      { ...section, items: [section.items[0], section.items[0]] },
    ]),
    /重複/,
  );
  assert.match(
    validateSections([
      { ...section, key: 'morning' },
      { ...section, key: 'afternoon' },
    ]),
    /重複/,
  );
});
test('採点者の自由な割り当て・解除を認め、自己採点者指定を拒否する', () => {
  assert.deepEqual(assignReviewer({ 1: 3, 2: null }, 2, 3), { 1: 3, 2: 3 });
  assert.deepEqual(assignReviewer({ 1: 3 }, 1, null), { 1: null });
  assert.throws(() => assignReviewer({}, 2, 2), /自分自身/);
});

test('別の小問は別々に選べるが、大問全体との重複は拒否する', async () => {
  const { overlaps } = await import('../../src/pages/admin/mockExamBuilder.ts');
  const a = {
    question_id: 3,
    experience_format_id: null,
    sub_question_number: 1,
  };
  const b = { ...a, sub_question_number: 2 };
  assert.equal(overlaps(a, b), false);
  assert.equal(overlaps(a, { ...b, sub_question_number: null }), true);
  const section = defaultSections('2', '2')[0];
  assert.equal(validateSections([{ ...section, items: [a, b] }]), '');
  assert.match(
    validateSections([
      { ...section, items: [a, { ...b, sub_question_number: null }] },
    ]),
    /重複/,
  );
  assert.match(
    validateSections([{ ...section, items: [a, null] }]),
    /問題2.*問題を選ぶ/,
  );
});

test('相互ペアと片方向を保存でき、未配置・自己ペア・複数の採点者を拒否する', async () => {
  const { pairAssignments } =
    await import('../../src/pages/admin/mockExamBuilder.ts');
  assert.deepEqual(pairAssignments([]), []);
  assert.deepEqual(pairAssignments([{ left: 2, right: 3, mutual: true }]), [
    { examinee_user_id: 2, reviewer_user_id: 3 },
    { examinee_user_id: 3, reviewer_user_id: 2 },
  ]);
  assert.deepEqual(pairAssignments([{ left: 2, right: 3, mutual: false }]), [
    { examinee_user_id: 2, reviewer_user_id: 3 },
  ]);
  assert.throws(
    () => pairAssignments([{ left: 2, right: null, mutual: true }]),
    /ペア1の左右/,
  );
  assert.throws(
    () => pairAssignments([{ left: 2, right: 2, mutual: true }]),
    /同じ人/,
  );
  assert.throws(
    () =>
      pairAssignments([
        { left: 2, right: 3, mutual: true },
        { left: 2, right: 4, mutual: false },
      ]),
    /複数/,
  );
});

test('小問の表示はその小問の空欄・画像と共通画像だけを保持し元データを変えない', async () => {
  const { scopedRecord } =
    await import('../../src/pages/admin/mockExamSources.ts');
  const original = {
    question_id: 1,
    text: '前文',
    sub_questions: [
      { number: 1, text: '小問1' },
      { number: 2, text: '小問2' },
    ],
    blanks: [
      { label: 'イ', sub_question_number: 1 },
      { label: 'ロ', sub_question_number: 2 },
    ],
    images: [
      { image_path: 'images/common.png', sub_question_number: null },
      { image_path: 'images/one.png', sub_question_number: 1 },
      { image_path: 'images/two.png', sub_question_number: 2 },
    ],
  };
  const selected = scopedRecord(original, 1);
  assert.deepEqual(
    selected.blanks.map((b) => b.label),
    ['イ'],
  );
  assert.deepEqual(
    selected.sub_questions.map((s) => s.number),
    [1],
  );
  assert.deepEqual(
    selected.images.map((i) => i.image_path),
    ['images/common.png', 'images/one.png'],
  );
  assert.equal(original.blanks.length, 2);
  assert.equal(original.images.length, 3);
  assert.equal(scopedRecord(original, null), original);
});

test('同じ大問の小問1を使用済みでも未使用の小問2を初期選択できる', async () => {
  const { availableQuestionScope, overlaps } =
    await import('../../src/pages/admin/mockExamBuilder.ts');
  const first = {
    question_id: 3,
    experience_format_id: null,
    sub_question_number: 1,
  };
  const used = (item) => overlaps(item, first);
  assert.equal(availableQuestionScope(3, [1, 2, 3], used), 2);
  assert.equal(availableQuestionScope(4, [1, 2], used), null);
  assert.equal(
    availableQuestionScope(3, [1, 2], (item) =>
      overlaps(item, { ...first, sub_question_number: null }),
    ),
    null,
  );
});

test('一次専用IDと二次の大問IDが同じでも重複としない', async () => {
  const { overlaps } = await import('../../src/pages/admin/mockExamBuilder.ts');
  const first = {
    question_id: null,
    first_exam_question_id: 1,
    experience_format_id: null,
  };
  const second = { question_id: 1, experience_format_id: null };
  assert.equal(overlaps(first, second), false);
  assert.equal(overlaps(first, { ...first }), true);
  assert.equal(
    validateSections([
      { key: 'main', time_limit_minutes: 130, items: [first] },
    ]),
    '',
  );
});
