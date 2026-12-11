import { api } from './client.ts';

// 経験記述のフォーマットと答え（F35）
export type ExperienceDocument = {
  introduction: string;
  overview_title: string;
  overview_instruction: string;
  notice: string;
  question1_title: string;
  question1_instruction: string;
  question2_title: string;
  question2_instruction: string;
};
export type ExperienceSection = {
  group?: 'overview' | 'question1' | 'question2' | null;
  label: string;
  hint: string;
  max_chars: number | null;
};
export type ExperienceFormat = {
  experience_format_id: number;
  title: string;
  grade: '1' | '2';
  sections: ExperienceSection[];
  document?: ExperienceDocument | null;
  is_active: boolean;
  updated_at: string;
  // 管理者の一覧だけ。このフォーマットで書かれた答えの数
  answer_count?: number;
};
export type ExperienceFormatDraft = {
  title: string;
  grade: '1' | '2';
  sections: ExperienceSection[];
  document?: ExperienceDocument | null;
  is_active: boolean;
  expected_updated_at?: string;
};
export type PeerReviewResult = {
  is_correct: boolean;
  comment: string | null;
  reviewed_at: string;
};
export type ExperienceAnswer = {
  review_request_mode?: 'explicit';
  review_requested_at?: string | null;
  source_question?: {
    question_id: number;
    version: number;
    year: number;
    number: number;
  };
  problem_images?: { label: string | null; url: string }[];
  experience_answer_id: number;
  user_id: number;
  experience_format_id: number;
  title: string;
  grade: '1' | '2';
  sections: ExperienceSection[];
  document?: ExperienceDocument | null;
  answers: string[];
  mock_exam_id: number | null;
  peer_review: PeerReviewResult | null;
  created_at: string;
  updated_at: string;
};
export type ExperienceAnswerPage = {
  items: ExperienceAnswer[];
  total: number;
  page: number;
  per_page: number;
};
export const EXPERIENCE_ANSWERS_PER_PAGE = 10;

export const getAdminExperienceFormats = () =>
  api<ExperienceFormat[]>('/admin/experience-formats');
export const saveExperienceFormat = (
  draft: ExperienceFormatDraft,
  id?: number,
) =>
  api<ExperienceFormat>(
    id ? `/admin/experience-formats/${id}` : '/admin/experience-formats',
    { method: id ? 'PUT' : 'POST', body: JSON.stringify(draft) },
  );
export const deleteExperienceFormat = (id: number) =>
  api<void>(`/admin/experience-formats/${id}`, { method: 'DELETE' });

export const getActiveExperienceFormats = () =>
  api<ExperienceFormat[]>('/experience-formats');
export const getLearnerExperienceAnswers = (userId: number, page: number) =>
  api<ExperienceAnswerPage>(
    `/admin/learners/${userId}/experience-answers?page=${page}&per_page=${EXPERIENCE_ANSWERS_PER_PAGE}`,
  );
export const saveExperienceAnswer = (
  body: {
    experience_format_id: number;
    answers: string[];
    mock_exam_id?: number | null;
    expected_updated_at?: string;
  },
  id?: number,
) =>
  api<ExperienceAnswer>(
    id ? `/me/experience-answers/${id}` : '/me/experience-answers',
    { method: id ? 'PUT' : 'POST', body: JSON.stringify(body) },
  );
