import { api } from './client.ts';
export const REPORTS_CHANGED_EVENT = 'shikaku:reports-changed';
export function notifyReportsChanged() {
  if (typeof window !== 'undefined')
    window.dispatchEvent(new Event(REPORTS_CHANGED_EVENT));
}
export type ReportDraft = {
  questionId: number;
  blankId: number | null;
  categories: string[];
  detail: string;
  examType?: 'first' | 'second';
};
export async function sendReport(draft: ReportDraft): Promise<number> {
  const result = await api<{ report_id: number }>('/reports', {
    method: 'POST',
    body: JSON.stringify({
      question_id: draft.questionId,
      blank_id: draft.blankId,
      content: `[報告項目：${draft.categories.join('・')}]\n${draft.detail.trim()}`,
      ...(draft.examType ? { exam_type: draft.examType } : {}),
    }),
  });
  notifyReportsChanged();
  return result.report_id;
}

export type AdminReport = {
  report_id: number;
  question_id: number;
  first_exam_question_id?: number | null;
  exam_type?: 'first' | 'second';
  question_title?: string | null;
  question_deleted?: boolean;
  content: string;
  status: string;
  reported_at: string;
};
export async function getOpenReportCount(
  signal?: AbortSignal,
): Promise<number> {
  // 一覧を全ページ読み込まず、未対応だけの総件数を使う。
  const result = await api<{ total: number }>(
    '/admin/reports?status=open&page=1&per_page=1',
    { signal },
  );
  return result.total;
}
export async function getAdminReports(): Promise<AdminReport[]> {
  const reports: AdminReport[] = [];
  for (let page = 1; ; page++) {
    const result = await api<{ items: AdminReport[]; total: number }>(
      `/admin/reports?page=${page}&per_page=100`,
    );
    reports.push(...result.items);
    if (reports.length >= result.total || !result.items.length) return reports;
  }
}

export async function getOpenReports(): Promise<AdminReport[]> {
  return api<AdminReport[]>('/reports/open');
}
