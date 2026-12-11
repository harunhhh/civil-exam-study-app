import { api } from './client.ts';
import type {
  ExamDate,
  ExamDraft,
  ExamGrade,
} from '../pages/admin/examDatesPreview';
type ApiExam = {
  exam_date_id: number;
  name: string;
  exam_date: string;
  grade: ExamGrade;
  version: number;
};
const fromApi = (exam: ApiExam): ExamDate => ({
  id: exam.exam_date_id,
  name: exam.name,
  date: exam.exam_date,
  grade: exam.grade ?? null,
  version: exam.version,
});
export async function getExamDates() {
  const exams: ExamDate[] = [];
  for (let page = 1; ; page++) {
    const result = await api<{ items: ApiExam[]; total: number }>(
      `/admin/exam-dates?page=${page}&per_page=100`,
    );
    exams.push(...result.items.map(fromApi));
    if (page * 100 >= result.total || !result.items.length) return exams;
  }
}
export async function saveExamDate(
  draft: ExamDraft,
  id: number | null,
  version?: number,
) {
  return fromApi(
    await api<ApiExam>(
      id === null ? '/admin/exam-dates' : `/admin/exam-dates/${id}`,
      {
        method: id === null ? 'POST' : 'PUT',
        body: JSON.stringify({
          name: draft.name.trim(),
          exam_date: draft.date,
          grade: draft.grade ?? null,
          version: id === null ? undefined : version,
        }),
      },
    ),
  );
}
export const deleteExamDate = (id: number) =>
  api<void>(`/admin/exam-dates/${id}`, { method: 'DELETE' });
