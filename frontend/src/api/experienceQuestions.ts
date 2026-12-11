import { api } from './client';
import type { ExperienceAnswer, ExperienceSection } from './experience';
export type ExperienceQuestionSummary = {
  question_id: number;
  version: number;
  year: number;
  number: number;
  title: string;
};
export type ExperienceQuestion = ExperienceQuestionSummary & {
  text: string;
  sections: (ExperienceSection & { blank_id: number })[];
  images: { label: string | null; url: string }[];
};
export const getExperienceQuestions = (page: number) =>
  api<{
    items: ExperienceQuestionSummary[];
    total: number;
    page: number;
    per_page: number;
  }>(`/me/experience-questions?page=${page}`);
export const getExperienceQuestion = (id: number) =>
  api<ExperienceQuestion>(`/me/experience-questions/${id}`);
export const saveQuestionExperience = (
  question: ExperienceQuestion,
  answers: string[],
) =>
  api<ExperienceAnswer>('/me/experience-question-answers', {
    method: 'POST',
    body: JSON.stringify({
      question_id: question.question_id,
      expected_version: question.version,
      answers,
    }),
  });
export const requestExperienceReview = (answer: ExperienceAnswer) =>
  api<ExperienceAnswer>(
    `/me/experience-answers/${answer.experience_answer_id}/review-request`,
    {
      method: 'POST',
      body: JSON.stringify({ expected_updated_at: answer.updated_at }),
    },
  );
