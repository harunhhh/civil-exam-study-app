import { api } from './client.ts';

// 管理者が見る、学習者1人の記述問題の解答履歴（F24）。新しい順で、空欄1つが1行。
export type AdminAnswerItem = {
  answer_log_id: number;
  question_id: number;
  grade: number;
  year: number;
  number: number;
  label: string;
  field: string;
  question_text?: string;
  sub_question_text?: string | null;
  sub_question_number?: number | null;
  question_images?: { label: string | null; url: string }[];
  question_choices?: string[];
  question_choice_images?: Record<
    string,
    { label: string | null; url: string }[]
  >;
  answer: string;
  // 本人の振り返り（S07）では正答を返さない
  correct_answer?: string;
  // 模擬試験の記述問題で、採点者がまだ判定していないときは空（F34）
  is_correct: boolean | null;
  review_type?: 'auto' | 'self' | 'peer' | 'pending' | null;
  peer_comment?: string | null;
  reviewed_at?: string | null;
  review_requested_at?: string | null;
  answered_at: string;
};

export type AdminAnswerHistory = {
  user_id: number;
  name: string;
  items: AdminAnswerItem[];
  total: number;
  page: number;
  per_page: number;
};

export const ANSWER_HISTORY_PER_PAGE = 10;

export const getLearnerAnswers = (
  userId: number,
  page: number,
  examType: 'second' | 'first' = 'second',
) =>
  api<AdminAnswerHistory>(
    examType === 'first'
      ? `/admin/learners/${userId}/answers?page=${page}&per_page=${ANSWER_HISTORY_PER_PAGE}&exam_type=first`
      : `/admin/learners/${userId}/answers?page=${page}&per_page=${ANSWER_HISTORY_PER_PAGE}&written_only=true`,
  );

// 学習者が自分の記述問題・1次試験の答えを振り返る（S07・F35）

export type AdminWrittenFeedbackPayload = {
  answer_log_id?: number | null;
  experience_answer_id?: number | null;
  is_correct: boolean;
  comment?: string | null;
  expected_reviewed_at?: string | null;
};

export const saveLearnerWrittenFeedback = (
  userId: number,
  payload: AdminWrittenFeedbackPayload,
) =>
  api<{
    peer_review_id: number;
    is_correct: boolean;
    comment: string | null;
    reviewed_at: string;
  }>(`/admin/learners/${userId}/written-feedback`, {
    method: 'POST',
    body: JSON.stringify({
      ...payload,
      comment: payload.comment?.trim() ? payload.comment.trim() : null,
    }),
  });
