import type {
  QuizQuestion,
  AnswerResult,
} from '../pages/learner/quizPreviewData';
import { api } from './client.ts';
export type NoticeRecipient = {
  recipient_id: number;
  user_id: number | null;
  name: string;
  status: 'not_started' | 'in_progress' | 'completed';
  completed_at: string | null;
  latest_completed_run_id: string | null;
  correct_count?: number | null;
  graded_count?: number | null;
  ungraded_count?: number;
  accuracy_rate?: number | null;
};
export type NoticeLearningProgress = {
  tracking_status: 'tracked' | 'not_tracked' | 'scheduled' | 'not_published';
  target_count: number | null;
  completed_count: number | null;
  average_accuracy_rate?: number | null;
  /** あとから学習中になり、まだ対象者に入っていない人数 */
  missing_count?: number;
  items: NoticeRecipient[];
  total: number;
  page: number;
  per_page: number;
};
export type NoticeSubmittedAnswers = {
  run_id: string;
  name: string;
  completed_at: string;
  correct_count?: number;
  graded_count?: number;
  ungraded_count?: number;
  accuracy_rate?: number | null;
  units: {
    question: QuizQuestion;
    answers: Record<string, string>;
    results: AnswerResult[];
  }[];
};
const learningProgressOf = (id: number, page: number) =>
  api<NoticeLearningProgress>(
    `/admin/announcements/${id}/learning-progress?page=${page}&per_page=10`,
  );

// お知らせ管理・管理者のホームでは、お知らせの数だけ学習状況の部品が並ぶ。
// 同じ瞬間に呼ばれた 1 ページ目の取得を集めて、まとめて 1 回の通信にする（N4）。
type Waiting = {
  resolve: (value: NoticeLearningProgress) => void;
  reject: (reason: unknown) => void;
};
const BATCH_LIMIT = 50;
let waiting = new Map<number, Waiting[]>();
let flushScheduled = false;

function settle(rows: Waiting[], result: Promise<NoticeLearningProgress>) {
  result.then(
    (value) => rows.forEach((row) => row.resolve(value)),
    (reason) => rows.forEach((row) => row.reject(reason)),
  );
}

function flushLearningProgress() {
  const batch = waiting;
  waiting = new Map();
  flushScheduled = false;
  const ids = [...batch.keys()];
  for (let start = 0; start < ids.length; start += BATCH_LIMIT) {
    const chunk = ids.slice(start, start + BATCH_LIMIT);
    if (chunk.length === 1) {
      settle(batch.get(chunk[0])!, learningProgressOf(chunk[0], 1));
      continue;
    }
    api<{ items: Record<string, NoticeLearningProgress | null> }>(
      `/admin/announcements/learning-progress?${chunk.map((id) => `ids=${id}`).join('&')}&per_page=10`,
    ).then(
      ({ items }) => {
        for (const id of chunk) {
          const value = items[String(id)];
          // 見つからないものは 1 件ずつ取り直し、今までどおりのエラーにする
          settle(
            batch.get(id)!,
            value ? Promise.resolve(value) : learningProgressOf(id, 1),
          );
        }
      },
      () => {
        for (const id of chunk)
          settle(batch.get(id)!, learningProgressOf(id, 1));
      },
    );
  }
}

export const getNoticeLearningProgress = (id: number, page = 1) => {
  if (page !== 1) return learningProgressOf(id, page);
  return new Promise<NoticeLearningProgress>((resolve, reject) => {
    waiting.set(id, [...(waiting.get(id) ?? []), { resolve, reject }]);
    if (!flushScheduled) {
      flushScheduled = true;
      setTimeout(flushLearningProgress, 0);
    }
  });
};
/** あとから学習中になった人を対象者に足す（お知らせが見えるようになり、集計にも入る） */
export const sendNoticeToCurrentLearners = (id: number) =>
  api<{ added_count: number }>(`/admin/announcements/${id}/recipients`, {
    method: 'POST',
  });
export const getNoticeSubmittedAnswers = (id: number, runId: string) =>
  api<NoticeSubmittedAnswers>(
    `/admin/announcements/${id}/learning-runs/${encodeURIComponent(runId)}`,
  );
