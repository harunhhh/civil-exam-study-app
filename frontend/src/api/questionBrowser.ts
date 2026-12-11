import { api } from './client.ts';
import type { QuizQuestion } from '../pages/learner/quizPreviewData';
import { singleAnswerQuestions } from '../pages/learner/singleAnswerQuestions.ts';
export type Mark = { manual: boolean; wrong: boolean };
export type BrowseAnswer = Mark & {
  blank_id: number;
  correct_answer: string;
  alt_answers: string[];
  explanation: string | null;
  images: {
    label: string | null;
    url: string;
    purpose: 'explanation' | 'alternative';
  }[];
};
export type BrowseUnit = { question: QuizQuestion; answers: BrowseAnswer[] };
export type BrowseData = {
  items: BrowseUnit[];
  total: number;
  page: number;
  per_page: number;
};
export function expandBrowseData(data: BrowseData): BrowseData {
  return {
    ...data,
    items: data.items.flatMap((item) =>
      singleAnswerQuestions([{ ...item.question, diagram: false }]).map(
        (question) => ({
          question,
          answers: item.answers.filter((a) =>
            question.blanks.some((b) => b.blank_id === a.blank_id),
          ),
        }),
      ),
    ),
  };
}
export async function getBrowseQuestions(query: string, page: number) {
  const params = new URLSearchParams(query);
  params.delete('mode');
  params.set('page', String(page));
  params.set('per_page', '20');
  return expandBrowseData(
    await api<BrowseData>(`/me/question-browser?${params}`),
  );
}
export const saveBrowseMarks = (
  blankIds: number[],
  update: { manual?: boolean; clear_wrong?: boolean },
) =>
  api<Record<string, Mark>>('/me/question-browser/marks', {
    method: 'PUT',
    body: JSON.stringify({ blank_ids: blankIds, ...update }),
  });
