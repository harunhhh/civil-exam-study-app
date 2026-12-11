import { singleAnswerQuestions } from '../pages/learner/singleAnswerQuestions';
import { api, type LiveQuestion } from './client';
import type {
  QuizStart,
  QuizQuestion,
  AnswerResult,
} from '../pages/learner/quizPreviewData';
export type ApiFilters = {
  grades: number[];
  years: number[];
  fields: string[];
  // 出題できる問題がある小分類（field は大分類名）
  subfields?: {
    subfield_id: number;
    field: string;
    theme: string;
    name: string;
  }[];
};
export const getQuizFilters = (grade: number, examType?: 'first' | 'second') =>
  api<ApiFilters>(
    `/filters?grade=${grade}${examType ? `&exam_type=${examType}` : ''}`,
  );
// 出題条件の画面を開いたあとに、管理者が分野名を変えたり削除したりすると、古い名前では
// 問題が見つからず「条件に合う問題がありません」になる。出題に失敗したら一覧を読み直し、
// 選んだ分野・年度がなくなっていれば、選び直すよう案内する
export async function recheckFilters(
  getFilters: (
    grade: number,
    examType?: 'first' | 'second',
  ) => Promise<ApiFilters>,
  start: QuizStart,
  message: string,
): Promise<{ filters: ApiFilters | null; message: string }> {
  try {
    const filters = await getFilters(
      start.grade,
      start.examType === 'first' ? 'first' : undefined,
    );
    if (
      start.mode === 'field' &&
      start.field &&
      !filters.fields.includes(start.field)
    )
      return {
        filters,
        message:
          '選んだ分野は名前が変わったか、削除されました。一覧を最新にしたので、選び直してください。',
      };
    if (
      start.mode === 'field' &&
      start.subfieldId &&
      !filters.subfields?.some(
        (subfield) => subfield.subfield_id === start.subfieldId,
      )
    )
      return {
        filters,
        message:
          '選んだ小分類は名前が変わったか、問題がなくなりました。一覧を最新にしたので、選び直してください。',
      };
    if (
      start.mode === 'year' &&
      start.year &&
      !filters.years.includes(start.year)
    )
      return {
        filters,
        message:
          '選んだ年度の問題がなくなりました。一覧を最新にしたので、選び直してください。',
      };
    return { filters, message };
  } catch {
    return { filters: null, message };
  }
}
// API は形式を省略すると短文記述を出さないので、「すべて」のときは3つとも指定する
function questionTypesOf(questionType?: string) {
  return questionType
    ? [questionType]
    : ['fill_in', 'correction', 'short_answer'];
}
/** 年度別の出題数の上限：その年度に出題できる問題（小問ごと）の数。出題 API は何も保存しない。 */
export async function countYearQuestions(
  grade: number,
  year: number | number[],
  questionType?: string,
  examType?: 'first' | 'second',
  period?: string,
): Promise<number> {
  const years = Array.isArray(year) ? year : [year];
  const response = await api<{ questions: LiveQuestion[] }>('/quiz-sessions', {
    method: 'POST',
    body: JSON.stringify({
      grade,
      years,
      fields: [],
      mode: 'year_order',
      count: 50,
      question_types:
        examType === 'first' ? ['choice'] : questionTypesOf(questionType),
      ...(examType ? { exam_type: examType } : {}),
      ...(period ? { period } : {}),
    }),
  });
  return singleAnswerQuestions(
    response.questions.map((question) => ({ ...question, diagram: false })),
  ).length;
}
export async function createQuiz(start: QuizStart): Promise<QuizQuestion[]> {
  const isMock = start.mode === 'test';
  const response = await api<{ questions: LiveQuestion[] }>('/quiz-sessions', {
    method: 'POST',
    body: JSON.stringify({
      grade: start.grade,
      years:
        start.years && start.years.length > 0
          ? start.years
          : start.year
            ? [start.year]
            : [],
      fields: start.mode === 'field' && start.field ? [start.field] : [],
      ...(start.mode === 'field' && start.subfieldId
        ? { subfield_ids: [start.subfieldId] }
        : {}),
      mode: isMock
        ? 'mock_exam'
        : start.mode === 'wrong'
          ? 'wrong_only'
          : start.mode === 'year'
            ? 'year_order'
            : 'random',
      // 年度別APIは全大問を返し、小問単位の出題数はsingleAnswerQuestionsで絞る。
      // 既存の抽選モードへ送る大問数は上限50のままにする。
      count: isMock
        ? 50
        : Math.min(Number.isFinite(start.count) ? start.count : 50, 50),
      question_types: questionTypesOf(start.questionType),
      ...(start.examType ? { exam_type: start.examType } : {}),
      ...(start.period ? { period: start.period } : {}),
    }),
  });
  if (!response.questions.length)
    throw new Error('条件に合う問題がありません。');
  return singleAnswerQuestions(
    response.questions.map((question) => ({
      ...question,
      diagram: false,
    })),
    start,
  );
}
// 自己採点（短文記述・誤りを正す）：revealOnly で答えだけを見て、selfJudged で自分の正誤を保存する
export type SelfAssessment = { revealOnly?: boolean; selfJudged?: boolean };
export async function gradeQuiz(
  question: QuizQuestion,
  answers: Record<number, string>,
  self: SelfAssessment = {},
): Promise<AnswerResult[]> {
  const response = await api<{ results: AnswerResult[] }>('/answers', {
    method: 'POST',
    body: JSON.stringify({
      question_id: question.question_id,
      submitted_only: true,
      ...(question.exam_type ? { exam_type: question.exam_type } : {}),
      ...(self.revealOnly && { reveal_only: true }),
      answers: question.blanks.map((blank) => ({
        blank_id: blank.blank_id,
        answer: answers[blank.blank_id] ?? '',
        ...(self.selfJudged !== undefined && {
          self_judged: self.selfJudged,
        }),
      })),
    }),
  });
  return response.results;
}
