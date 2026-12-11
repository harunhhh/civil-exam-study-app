import { api } from './client.ts';
import type { PreviewRecord } from '../pages/learner/mypagePreviewData';
export type ProgressSummary = {
  question_count: number;
  answered_count: number;
  correct_count: number;
  accuracy: number;
};
// 履歴全件を取り直さず、本人の既存集計をそのまま使う。
export const getMyProgressSummary = (examType?: 'all' | 'first' | 'second') =>
  api<ProgressSummary>(
    examType === 'first'
      ? '/me/progress?exam_type=first'
      : examType === 'all'
        ? '/me/progress?exam_type=all'
        : '/me/progress',
  );
type History = {
  items: {
    grade: number;
    year: number;
    period?: string | null;
    field: string;
    subfield?: string | null;
    answered_at: string;
    is_correct: boolean | null;
  }[];
  total: number;
};
export async function getMyRecords(
  examType?: 'all' | 'first' | 'second',
): Promise<PreviewRecord[]> {
  if (examType === 'all') {
    const [secondRecords, firstRecords] = await Promise.all([
      getMyRecords('second'),
      getMyRecords('first'),
    ]);
    return [...secondRecords, ...firstRecords];
  }
  const typeParam = examType === 'first' ? '&exam_type=first' : '';
  // 取得途中の追加でページ境界が動いたら、部分結果を捨てて読み直す。
  for (let attempt = 0; attempt < 3; attempt++) {
    const records: PreviewRecord[] = [];
    let fetchedCount = 0;
    let expectedTotal: number | undefined;
    for (let page = 1; ; page++) {
      const history = await api<History>(
        `/me/answers?page=${page}&per_page=100${typeParam}`,
      );
      expectedTotal ??= history.total;
      if (history.total !== expectedTotal) break;
      fetchedCount += history.items.length;
      records.push(
        ...history.items
          .filter((row) => row.is_correct !== null)
          .map((row) => ({
            grade: row.grade,
            year: row.year,
            period: row.period ?? null,
            field: row.field,
            subfield: row.subfield ?? null,
            date: new Intl.DateTimeFormat('sv-SE', {
              timeZone: 'Asia/Tokyo',
            }).format(new Date(row.answered_at)),
            answered: 1,
            correct: row.is_correct === true ? 1 : 0,
          })),
      );
      if (fetchedCount === expectedTotal) return records;
      if (!history.items.length || fetchedCount > expectedTotal) break;
    }
  }
  throw new Error(
    '学習履歴が取得中に更新されました。少し待って再読み込みしてください。',
  );
}

export type GradeData = {
  today: string;
  users: {
    user_id: number;
    name: string;
    email: string;
    role: 'learner' | 'admin';
    target_grade: '1' | '2' | 'both' | null;
    is_studying: boolean;
  }[];
  records: (PreviewRecord & { user_id: number })[];
};
export const getGradeRecords = (examType?: 'all' | 'first' | 'second') =>
  api<GradeData>(
    examType === 'first'
      ? '/admin/grades/records?exam_type=first'
      : examType === 'all'
        ? '/admin/grades/records?exam_type=all'
        : '/admin/grades/records',
  );

// 試験日ごとの成績（F23）。期間は同じ級の前の試験日から、その試験日の前日まで
export type ExamDateGradeData = {
  exam_dates: {
    exam_date_id: number;
    name: string;
    exam_date: string;
    grade: '1' | '2' | null;
    period_start: string | null;
    period_end: string;
  }[];
  records: {
    exam_date_id: number;
    user_id: number;
    answered: number;
    correct: number;
    pending: number;
  }[];
};
export const getExamDateGrades = (examType?: 'all' | 'first' | 'second') =>
  api<ExamDateGradeData>(
    examType === 'first'
      ? '/admin/grades/exam-dates?exam_type=first'
      : examType === 'all'
        ? '/admin/grades/exam-dates?exam_type=all'
        : '/admin/grades/exam-dates',
  );
