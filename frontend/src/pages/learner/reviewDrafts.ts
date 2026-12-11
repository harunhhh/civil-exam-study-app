import type { PeerReview, ReviewDraft } from '../../api/mockExamAttempts';

export const reviewKey = (item: PeerReview) =>
  `${item.kind}:${item.answer_log_id ?? item.experience_answer_id}`;

export type LearnerReviewGroup = {
  userKey: string;
  learnerName: string;
  learnerUserId: number | null;
  items: PeerReview[];
  pendingCount: number;
};

export function groupReviewsByLearner(
  items: PeerReview[],
): LearnerReviewGroup[] {
  const map = new Map<string, LearnerReviewGroup>();
  for (const item of items) {
    const userKey =
      item.learner_user_id != null
        ? `user:${item.learner_user_id}`
        : item.learner_name
          ? `name:${item.learner_name}`
          : 'anonymous';
    const learnerName = item.learner_name ?? '対象者（匿名）';
    let group = map.get(userKey);
    if (!group) {
      group = {
        userKey,
        learnerName,
        learnerUserId: item.learner_user_id ?? null,
        items: [],
        pendingCount: 0,
      };
      map.set(userKey, group);
    }
    group.items.push(item);
    if (item.is_correct === null && item.can_review !== false) {
      group.pendingCount += 1;
    }
  }
  return Array.from(map.values());
}

export function filterReviewsByLearner(
  items: PeerReview[],
  userKey: string,
): PeerReview[] {
  if (!userKey || userKey === 'all') return items;
  return items.filter((item) => {
    const key =
      item.learner_user_id != null
        ? `user:${item.learner_user_id}`
        : item.learner_name
          ? `name:${item.learner_name}`
          : 'anonymous';
    return key === userKey;
  });
}

export function reviewStatusText(
  item: PeerReview,
  draft?: ReviewDraft,
): string {
  if (draft) {
    const state =
      draft.correct === true
        ? '正解（未送信）'
        : draft.correct === false
          ? '不正解（未送信）'
          : 'コメント入力中（未送信）';
    return state;
  }
  if (item.is_correct === null) return '採点待ち';
  return item.is_correct ? '採点済み（正解）' : '採点済み（不正解）';
}

export function changeReviewDraft(
  drafts: Record<string, ReviewDraft>,
  item: PeerReview,
  value: Partial<Pick<ReviewDraft, 'correct' | 'comment'>>,
) {
  const key = reviewKey(item);
  const original = drafts[key]?.item ?? item;
  const next = {
    ...(drafts[key] ?? {
      item: original,
      correct: original.is_correct ?? undefined,
      comment: original.comment ?? '',
    }),
    ...value,
  };
  const result = { ...drafts };
  if (
    next.correct === (original.is_correct ?? undefined) &&
    next.comment === (original.comment ?? '')
  )
    delete result[key];
  else result[key] = next;
  return result;
}
