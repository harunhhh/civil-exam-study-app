import { api, type LiveQuestion } from './client.ts';
import type { ExperienceDocument, ExperienceSection } from './experience';
export type AttemptUnit = {
  first_exam_question_id?: number;
  kind: 'question' | 'experience';
  question: LiveQuestion | null;
  experience: {
    experience_format_id: number;
    title: string;
    sections: ExperienceSection[];
    document?: ExperienceDocument | null;
  } | null;
};
export type ScoreSummary = {
  total_items: number;
  correct_items: number;
  graded_items: number;
  score: number;
  max_score: number;
  percentage: number;
  is_all_graded: boolean;
};
export type MockAttempt = {
  review_request_available?: boolean;
  grading_request?: { requested_at: string } | null;
  attempt_id: string;
  mock_exam_id: number;
  title: string;
  grading_mode?: 'peer' | 'individual';
  score_summary?: ScoreSummary | null;
  review?: {
    unit_index: number;
    results: {
      blank_id: number;
      correct_answer: string;
      alt_answers: string[];
      explanation: string | null;
      is_correct: boolean | null;
    }[];
  }[];
  section_key: string;
  units: AttemptUnit[];
  answers: Record<string, Record<string, string>>;
  started_at: string;
  expires_at: string;
  finished_at: string | null;
  version: number;
};
export type PublicMockExam = {
  mock_exam_id: number;
  announcement_id?: number | null;
  source_mock_exam_id?: number | null;
  legacy_exam_id?: number | null;
  title: string;
  created_at?: string;
  grade: string;
  exam_stage: string;
  grading_mode?: 'peer' | 'individual';
  delivery_status?: 'active' | 'expired';
  delivery_expires_at?: string | null;
  sections: {
    key: string;
    time_limit_minutes: number;
    question_count: number;
    attempt_id: string | null;
    finished: boolean;
  }[];
};
export const getPublicMockExams = (
  individual = false,
  assignedOnly = false,
  includeExpired = false,
) => {
  const filters = [
    individual ? 'individual=true' : '',
    assignedOnly ? 'assigned_only=true' : '',
    includeExpired ? 'include_expired=true' : '',
  ]
    .filter(Boolean)
    .join('&');
  return api<{ items: PublicMockExam[] }>(
    `/mock-exams${filters ? `?${filters}` : ''}`,
  );
};
export const startMockAttempt = (
  id: number,
  key: string,
  individual = false,
  retake = false,
  randomize = false,
) =>
  api<MockAttempt>(`/mock-exams/${id}/attempts`, {
    method: 'POST',
    body: JSON.stringify({
      section_key: key,
      ...(individual ? { individual: true } : {}),
      ...(retake ? { retake: true } : {}),
      ...(randomize ? { randomize: true } : {}),
    }),
  });
export const getMockAttempt = (id: string) =>
  api<MockAttempt>(`/me/mock-exam-attempts/${encodeURIComponent(id)}`);
export const submitMockSelfAssessment = (
  attemptId: string,
  unitIndex: number,
  blankId: number,
  isCorrect: boolean,
) =>
  api<MockAttempt>(
    `/me/mock-exam-attempts/${encodeURIComponent(attemptId)}/self-assessment`,
    {
      method: 'PUT',
      body: JSON.stringify({
        unit_index: unitIndex,
        blank_id: blankId,
        is_correct: isCorrect,
      }),
    },
  );
export const saveMockAttempt = (
  attempt: MockAttempt,
  answers: MockAttempt['answers'],
  finish = false,
) =>
  api<MockAttempt>(
    `/me/mock-exam-attempts/${attempt.attempt_id}${finish ? '/finish' : ''}`,
    {
      method: finish ? 'POST' : 'PUT',
      body: JSON.stringify({ version: attempt.version, answers }),
    },
  );
export type PeerReview = {
  peer_review_id: number | null;
  kind: 'short_answer' | 'experience';
  answer_log_id: number | null;
  experience_answer_id: number | null;
  mock_exam_id: number | null;
  mock_exam_title: string;
  grade?: string;
  question_title: string;
  question_text?: string | null;
  question_images?: { label: string | null; url: string }[];
  reviewed_at?: string | null;
  answered_at?: string;
  learner_answer: string | { label: string; hint: string; answer: string }[];
  model_answer: string | null;
  explanation: string | null;
  key_points: string[];
  is_correct: boolean | null;
  comment: string | null;
  learner_user_id?: number | null;
  learner_name?: string | null;
  can_review?: boolean;
};
export const getReviewCount = () =>
  api<{ pending_count: number }>('/peer-reviews/pending-count');
/** 回答者ごとの件数（表示中のページではなく、条件に合うすべての件数） */
export type LearnerReviewTotal = {
  learner_user_id: number;
  learner_name: string;
  total: number;
  pending_count: number;
};
export const getReviews = (
  page: number,
  status = 'all',
  learnerUserId?: number | null,
) =>
  api<{
    items: PeerReview[];
    total: number;
    pending_count: number;
    learner_totals?: LearnerReviewTotal[];
  }>(
    `/peer-reviews/assigned?page=${page}&per_page=20${status === 'all' ? '' : `&status=${status}`}${learnerUserId ? `&learner_user_id=${learnerUserId}` : ''}`,
  );

export type ReviewDraft = {
  item: PeerReview;
  correct?: boolean;
  comment: string;
};
export const submitReviews = (drafts: ReviewDraft[]) =>
  api<{ sent_count: number }>('/peer-reviews/batch', {
    method: 'POST',
    body: JSON.stringify({
      reviews: drafts.map(({ item, correct, comment }) => ({
        answer_log_id: item.answer_log_id,
        experience_answer_id: item.experience_answer_id,
        mock_exam_id: item.mock_exam_id,
        is_correct: correct,
        comment,
        check_version: true,
        expected_reviewed_at: item.reviewed_at ?? null,
      })),
    }),
  });
export type PeerFeedback = {
  peer_review_id: number | null;
  feedback_kind?: 'peer' | 'question';
  feedback_id?: number;
  mock_exam_id: number | null;
  mock_exam_title: string;
  question_title: string;
  question_text?: string;
  question_images?: PeerReview['question_images'];
  learner_answer: PeerReview['learner_answer'];
  model_answer: string | null;
  explanation?: string | null;
  key_points?: string[];
  is_correct: boolean | null;
  comment: string | null;
  /** 採点した解答をいつ答えたか（解き直した最新の解答とは違うことがある） */
  answered_at?: string | null;
  reviewed_at: string;
  seen_at: string | null;
  unread: boolean;
};
export type FeedbackDelivery = {
  delivery_id: string;
  mock_exam_title: string;
  reviewed_at: string;
  question_count: number;
  unread_count: number;
};
export const getFeedbackDeliveries = (page = 1, unreadOnly = false) =>
  api<{ items: FeedbackDelivery[]; total: number; unread_count: number }>(
    `/peer-reviews/feedback-deliveries?page=${page}&unread_only=${unreadOnly}`,
  );
export const getFeedbackDelivery = (id: string) =>
  api<{ items: PeerFeedback[] }>(
    `/peer-reviews/feedback-deliveries/${encodeURIComponent(id)}`,
  );
export const confirmFeedbackDelivery = (id: string, items: PeerFeedback[]) =>
  api(`/peer-reviews/feedback-deliveries/${encodeURIComponent(id)}/seen`, {
    method: 'POST',
    body: JSON.stringify({
      items: items.map((item) => ({
        kind: item.feedback_kind ?? 'peer',
        id: item.feedback_id ?? item.peer_review_id,
        expected_reviewed_at: item.reviewed_at,
      })),
    }),
  });

export const requestPersonalMockReview = (attempt: MockAttempt) =>
  api<MockAttempt>(
    `/me/mock-exam-attempts/${attempt.attempt_id}/review-request`,
    {
      method: 'POST',
      body: JSON.stringify({ version: attempt.version }),
    },
  );
