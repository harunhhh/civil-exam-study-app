import { api } from './client.ts';

export type TargetGrade = '1' | '2' | 'both' | null;
export type LearnerExamDate = {
  exam_date_id: number;
  name: string;
  exam_date: string;
  grade: '1' | '2' | null;
  version: number;
};
export type ExamSettingsDraft = {
  target_grade: TargetGrade;
  is_studying: boolean;
  selected_exam_date_ids: number[];
};
export type LearnerExamSettings = ExamSettingsDraft & {
  selected_exam_dates: (LearnerExamDate & { days_remaining: number })[];
};
export const getLearnerExamSettings = () =>
  api<LearnerExamSettings>('/me/exam-settings');
export const saveLearnerExamSettings = (draft: ExamSettingsDraft) =>
  api<LearnerExamSettings>('/me/exam-settings', {
    method: 'PUT',
    body: JSON.stringify({
      target_grade: draft.target_grade,
      is_studying: draft.is_studying,
      selected_exam_date_ids: draft.selected_exam_date_ids,
    }),
  });

// 本人向けの候補を最後のページまで取得する。途中失敗時は一部だけを返さない。
export async function getSelectableExamDates(): Promise<LearnerExamDate[]> {
  const dates = new Map<number, LearnerExamDate>();
  for (let page = 1; ; page++) {
    const result = await api<{ items: LearnerExamDate[]; total: number }>(
      `/exam-dates?page=${page}&per_page=100`,
    );
    if (
      !result ||
      !Array.isArray(result.items) ||
      !Number.isInteger(result.total) ||
      result.total < 0
    ) {
      throw new Error(
        '試験日の一覧を読み込めませんでした。再読み込みしてください。',
      );
    }
    const previousSize = dates.size;
    for (const exam of result.items) dates.set(exam.exam_date_id, exam);
    if (dates.size >= result.total) return [...dates.values()];
    if (dates.size === previousSize)
      throw new Error(
        '試験日の一覧をすべて読み込めませんでした。再読み込みしてください。',
      );
  }
}
