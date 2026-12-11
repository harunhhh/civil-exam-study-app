import { api } from './client';
import { notifyReportsChanged } from './reports';
import type { EditableQuestion } from '../pages/admin/questionEditPreview';
import type { ManagedField } from '../pages/admin/fieldManagementPreview';
type ApiQuestion = {
  question_id: number;
  question_type?: string;
  sub_questions?: { number: number; text: string; sub_question_id?: number }[];
  grade: number;
  year: number;
  number: number;
  field_id: number;
  field: string;
  text: string;
  images: { image_id: number; label: string | null; image_path: string }[];
  deleted_at: string | null;
  blanks: {
    blank_id: number;
    label: string;
    correct_answer: string;
    alt_answers: string[];
    choices: string[] | null;
    explanation: string | null;
    images?: { purpose: string }[];
  }[];
  version: number;
};
export type EditReport = {
  id: number;
  questionId: number;
  title: string;
  body: string;
  blankId?: number;
  status?: string;
};
const fromApi = (q: ApiQuestion): EditableQuestion => ({
  id: q.question_id,
  questionType: q.question_type,
  subQuestions: q.sub_questions,
  grade: String(q.grade),
  year: String(q.year),
  number: String(q.number),
  fieldId: q.field_id,
  field: q.field,
  text: q.text,
  imagePaths: q.images.map((image) =>
    image.label ? `${image.label}（${image.image_path}）` : image.image_path,
  ),
  image: null,
  diagram: false,
  deletedAt: q.deleted_at,
  blanks: q.blanks.map((blank) => ({
    id: blank.blank_id,
    label: blank.label,
    answer: blank.correct_answer,
    alternatives: blank.alt_answers.join('\n'),
    choices: (blank.choices ?? []).join('\n'),
    explanation: blank.explanation ?? '',
    explanationImages: (blank.images ?? []).filter(
      (image) => image.purpose !== 'alternative',
    ).length,
  })),
  version: q.version,
});
async function pages<T>(path: string): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; ; page++) {
    const result = await api<{ items: T[]; total: number }>(
      `${path}${path.includes('?') ? '&' : '?'}page=${page}&per_page=100`,
    );
    items.push(...result.items);
    if (page * 100 >= result.total || !result.items.length) return items;
  }
}
export async function getQuestionEditorData() {
  const [active, deleted, fields, reports] = await Promise.all([
    pages<ApiQuestion>('/admin/questions'),
    pages<ApiQuestion>('/admin/questions?deleted=true'),
    pages<{ field_id: number; name: string; display_order: number }>(
      '/admin/fields',
    ),
    pages<{
      report_id: number;
      question_id: number;
      content: string;
      status: string;
    }>('/admin/reports'),
  ]);
  return {
    questions: [...active, ...deleted].map(fromApi),
    fields: fields.map((field): ManagedField => ({
      id: field.field_id,
      name: field.name,
      order: field.display_order,
    })),
    reports: reports.map((report): EditReport => ({
      id: report.report_id,
      questionId: report.question_id,
      title: `報告 #${report.report_id}`,
      body: report.content,
      status: report.status,
    })),
  };
}
const lines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
export async function saveQuestion(question: EditableQuestion) {
  return fromApi(
    await api<ApiQuestion>(`/admin/questions/${question.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        grade: Number(question.grade),
        year: Number(question.year),
        number: Number(question.number),
        field_id: question.fieldId,
        text: question.text,
        question_type: question.questionType,
        sub_questions: question.subQuestions?.length
          ? question.subQuestions
          : undefined,
        blanks: question.blanks.map((blank) => ({
          blank_id: blank.id,
          label: blank.label,
          correct_answer: blank.answer.trim(),
          alt_answers: lines(blank.alternatives),
          choices: lines(blank.choices).length ? lines(blank.choices) : null,
        })),
        version: question.version,
      }),
    }),
  );
}
export async function saveExplanations(
  question: EditableQuestion,
  previous: EditableQuestion,
) {
  const explanations = question.blanks
    .filter(
      (blank) =>
        blank.explanation.trim() &&
        blank.explanation.trim() !==
          previous.blanks
            .find((old) => old.id === blank.id)
            ?.explanation.trim(),
    )
    .map((blank) => ({ blank_id: blank.id, body: blank.explanation.trim() }));
  if (explanations.length)
    await api(`/admin/questions/${question.id}/explanations`, {
      method: 'PUT',
      body: JSON.stringify({ explanations }),
    });
}
export const deleteQuestion = (id: number) =>
  api<void>(`/admin/questions/${id}`, { method: 'DELETE' });
export const restoreQuestion = async (id: number) =>
  fromApi(
    await api<ApiQuestion>(`/admin/questions/${id}/restore`, {
      method: 'POST',
    }),
  );
export const resolveReport = async (id: number) => {
  const result = await api(`/admin/reports/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'resolved' }),
  });
  notifyReportsChanged();
  return result;
};
