import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  changeReviewDraft,
  filterReviewsByLearner,
  groupReviewsByLearner,
  reviewKey,
  reviewStatusText,
} from '../../src/pages/learner/reviewDrafts.ts';

test('別ページの入力を保持し、不正解を選んだ入力もまとめて送信できる形に残す', () => {
  const first = {
    kind: 'short_answer',
    answer_log_id: 1,
    is_correct: null,
    comment: null,
  };
  const second = {
    kind: 'experience',
    experience_answer_id: 1,
    is_correct: null,
    comment: null,
  };
  const original = changeReviewDraft({}, first, { correct: false });
  const next = changeReviewDraft(original, second, {
    correct: true,
    comment: '具体的です',
  });
  assert.equal(Object.keys(original).length, 1);
  assert.equal(Object.keys(next).length, 2);
  assert.equal(next[reviewKey(first)].correct, false);
  assert.equal(next[reviewKey(second)].comment, '具体的です');
});
test('サーバーを読み直しても未送信入力の採点版を黙って置き換えない', () => {
  const item = {
    kind: 'short_answer',
    answer_log_id: 1,
    is_correct: false,
    comment: '元',
    reviewed_at: 'old',
  };
  const draft = changeReviewDraft({}, item, { comment: '入力中' });
  const changed = changeReviewDraft(
    draft,
    { ...item, reviewed_at: 'new' },
    { correct: true },
  );
  assert.equal(changed[reviewKey(item)].item.reviewed_at, 'old');
  assert.equal(changed[reviewKey(item)].comment, '入力中');
  const restored = changeReviewDraft(draft, item, { comment: '元' });
  assert.deepEqual(restored, {});
});

test('回答者ごとに採点待ち一覧をグループ化・絞り込みし、未送信入力の状態を表示する', () => {
  const items = [
    {
      kind: 'short_answer',
      answer_log_id: 10,
      learner_user_id: 2,
      learner_name: '山田太郎',
      is_correct: null,
      comment: null,
    },
    {
      kind: 'experience',
      experience_answer_id: 20,
      learner_user_id: 2,
      learner_name: '山田太郎',
      is_correct: true,
      comment: '良好',
    },
    {
      kind: 'short_answer',
      answer_log_id: 30,
      learner_user_id: 3,
      learner_name: '佐藤花子',
      is_correct: null,
      comment: null,
    },
  ];
  const groups = groupReviewsByLearner(items);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].userKey, 'user:2');
  assert.equal(groups[0].learnerName, '山田太郎');
  assert.equal(groups[0].items.length, 2);
  assert.equal(groups[0].pendingCount, 1);
  assert.equal(groups[1].userKey, 'user:3');
  assert.equal(groups[1].pendingCount, 1);

  const filtered = filterReviewsByLearner(items, 'user:2');
  assert.equal(filtered.length, 2);
  assert.equal(filterReviewsByLearner(items, 'all').length, 3);

  const drafts = changeReviewDraft({}, items[0], {
    correct: true,
    comment: 'OK',
  });
  assert.equal(
    reviewStatusText(items[0], drafts[reviewKey(items[0])]),
    '正解（未送信）',
  );
  assert.equal(reviewStatusText(items[1]), '採点済み（正解）');
  assert.equal(reviewStatusText(items[2]), '採点待ち');
});
