import { api } from './client.ts';

/** 学習期間（学習中にした日から外した日まで）と、その期間の成績 */
export type StudyPeriod = {
  period_id: number;
  user_id: number;
  exam_date_id: number | null;
  exam_name: string | null;
  exam_day: string | null;
  started_at: string;
  /** 空なら、まだ学習中（期間が続いている） */
  ended_at: string | null;
  version: number;
  answered: number;
  correct: number;
  pending: number;
  accuracy_rate: number | null;
};
export type StudyPeriodChange = {
  changed_at: string;
  changed_by_name: string | null;
  field: string;
  old_value: string | null;
  new_value: string | null;
};
export type PeriodGradeRow = {
  user_id: number;
  name: string;
  target_grade: string | null;
  exams: string[];
  answered: number;
  correct: number;
  pending: number;
  accuracy_rate: number | null;
};

export const getOwnStudyPeriods = () =>
  api<{ items: StudyPeriod[] }>('/me/study-periods');
export const getLearnerStudyPeriods = (userId: number) =>
  api<{ items: StudyPeriod[] }>(`/admin/users/${userId}/study-periods`);
export const getStudyPeriodChanges = (periodId: number) =>
  api<{ items: StudyPeriodChange[] }>(
    `/admin/study-periods/${periodId}/changes`,
  );
export const correctStudyPeriod = (
  periodId: number,
  body: {
    start_day: string;
    end_day: string | null;
    exam_date_id: number | null;
    version: number;
  },
) =>
  api<StudyPeriod>(`/admin/study-periods/${periodId}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
export const getPeriodGrades = (startDay: string, endDay: string) =>
  api<{
    start_day: string;
    end_day: string;
    items: PeriodGradeRow[];
    total: {
      answered: number;
      correct: number;
      pending: number;
      accuracy_rate: number | null;
    };
  }>(
    `/admin/grades/study-periods?start_day=${encodeURIComponent(startDay)}&end_day=${encodeURIComponent(endDay)}`,
  );
