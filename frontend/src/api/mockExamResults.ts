import { api } from './client.ts';
import type { PeerReview, ScoreSummary } from './mockExamAttempts';

export type MockParticipation = {
  mock_exam_id: number;
  studying_count: number;
  completed_count: number;
  started_count: number;
  pairs?: {
    examinee_user_id: number;
    examinee_name: string;
    reviewer_user_id: number | null;
    reviewer_name: string | null;
  }[];
  learner_scores?: {
    user_id: number;
    name: string;
    status: 'not_started' | 'in_progress' | 'completed';
    correct_items: number | null;
    graded_items: number | null;
    total_items: number | null;
    accuracy_rate: number | null;
  }[];
};
export type MockResults = MockParticipation & {
  title: string;
  total: number;
  items: {
    user_id: number;
    name: string;
    is_studying: boolean;
    sections: {
      purpose?: 'assigned' | 'personal';
      key: string;
      status: 'not_started' | 'in_progress' | 'completed';
      score_summary?: ScoreSummary | null;
    }[];
  }[];
};
export type LearnerMockResults = {
  mock_exam_title: string;
  attempt_statuses?: {
    key: string;
    purpose: 'assigned' | 'personal';
    status: 'not_started' | 'in_progress' | 'completed';
  }[];
  user_id: number;
  name: string;
  sections: {
    attempt_id: string;
    purpose?: 'assigned' | 'personal';
    key: string;
    started_at?: string;
    finished_at: string;
    grading_mode: 'peer' | 'individual';
    score_summary?: ScoreSummary | null;
    units: {
      unit_index: number;
      model_answer: string;
      grading_items: {
        kind: 'short_answer' | 'experience';
        answer_log_id: number | null;
        experience_answer_id: number | null;
        label: string;
        is_correct: boolean | null;
        reviewed_at: string | null;
        comment?: string | null;
      }[];
      feedback: {
        feedback_id: number;
        comment: string | null;
        reviewed_at: string;
      } | null;
      title: string;
      text: string;
      sub_questions: { number: number; text: string }[];
      images: {
        url: string;
        label: string | null;
        sub_question_number?: number | null;
      }[];
      answers: {
        label: string;
        answer_log_id?: number | null;
        answer: string;
        is_correct: boolean | null;
        comment: string | null;
      }[];
    }[];
  }[];
};
export const getMockParticipation = () =>
  api<{ items: MockParticipation[] }>('/admin/mock-exams/participation');
export const getMockResults = (examId: number, page: number) =>
  api<MockResults>(`/admin/mock-exams/${examId}/results?page=${page}`);
export const getLearnerMockResults = (examId: number, userId: number) =>
  api<LearnerMockResults>(`/admin/mock-exams/${examId}/results/${userId}`);
export type QuestionFeedbackInput = {
  attempt_id: string;
  unit_index: number;
  comment: string;
  expected_reviewed_at: string | null;
  grades: {
    answer_log_id: PeerReview['answer_log_id'];
    experience_answer_id: PeerReview['experience_answer_id'];
    mock_exam_id: number;
    is_correct: boolean;
    expected_reviewed_at: string | null;
    check_version: true;
  }[];
};
export const sendQuestionFeedback = (
  examId: number,
  userId: number,
  items: QuestionFeedbackInput[],
) =>
  api<{ sent_count: number; updated_count: number }>(
    `/admin/mock-exams/${examId}/results/${userId}/feedback`,
    { method: 'POST', body: JSON.stringify({ items }) },
  );
export const resultPartName = (key: string) =>
  key === 'morning' ? '午前の部' : key === 'afternoon' ? '午後の部' : '試験';
