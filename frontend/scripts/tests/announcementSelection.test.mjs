import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appendAnnouncementQuestions } from '../../src/components/announcementSelection.ts';
const all = Array.from({ length: 25 }, (_, index) => ({
  question_id: index + 1,
  grade: 2,
}));
test('一括選択は既存の順番を保持して重複なく追加する', () => {
  assert.deepEqual(
    appendAnnouncementQuestions([3, 1], [all[0], all[1], all[2]], all),
    [3, 1, 2],
  );
  assert.deepEqual(
    appendAnnouncementQuestions([], all.slice(0, 20), all),
    Array.from({ length: 20 }, (_, i) => i + 1),
  );
});
test('年度分を20大問を超えて選べるが複数級は理由を知らせる', () => {
  assert.equal(appendAnnouncementQuestions([], all, all).length, 25);
  const first = { question_id: 100, grade: 1 };
  assert.throws(
    () => appendAnnouncementQuestions([1], [first], [...all, first]),
    /級.*絞り込/,
  );
  const original = [1, 2];
  assert.equal(appendAnnouncementQuestions(original, all, all).length, 25);
  assert.deepEqual(original, [1, 2]);
});
test('取得できなくなった既存選択を黙って落とさない', () => {
  assert.throws(
    () => appendAnnouncementQuestions([999], all.slice(0, 1), all),
    /読み直/,
  );
});

test('模擬試験も複数・上限なしで順番を保って選び、非公開は拒否する', async () => {
  const { appendAnnouncementMocks } =
    await import('../../src/components/announcementSelection.ts');
  const mocks = Array.from({ length: 30 }, (_, i) => ({
    mock_exam_id: i + 1,
    is_published: true,
  }));
  assert.equal(appendAnnouncementMocks([], mocks, mocks).length, 30);
  assert.deepEqual(
    appendAnnouncementMocks([2], [mocks[0], mocks[1]], mocks),
    [2, 1],
  );
  assert.throws(
    () =>
      appendAnnouncementMocks(
        [],
        [{ mock_exam_id: 99, is_published: false }],
        [...mocks, { mock_exam_id: 99, is_published: false }],
      ),
    /公開中/,
  );
});
