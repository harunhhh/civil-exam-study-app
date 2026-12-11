import {
  getWorkspaceRecords,
  type WorkspaceRecord,
} from '../../../../api/importWorkspace';
import { getQuestionsByIds } from '../../../../api/questionSearch';
import { resolveReport } from '../../../../api/questions';
import { getAdminReports, type AdminReport } from '../../../../api/reports';
import { reportStage } from '../../reportDisplay';

import { getFirstExamQuestion } from '../../../../api/firstExam';
import type { WorkspaceController } from '../workspaceTypes';

export async function markReportResolved(
  workspace: WorkspaceController,
  id: number,
) {
  const { run, setReports } = workspace;

  await run('報告を対応済みにしています…', async () => {
    await resolveReport(id);
    setReports((rows) =>
      rows.map((row) =>
        row.report_id === id ? { ...row, status: 'resolved' } : row,
      ),
    );
  });
}

export async function openReports(workspace: WorkspaceController) {
  const {
    reportsDialog,
    run,
    setReportRecords,
    setReports,
    setReportsError,
    setSelectedReportId,
  } = workspace;

  await run('報告一覧を取得しています…', async () => {
    const [items, active, deleted] = await Promise.all([
      getAdminReports(),
      getWorkspaceRecords(false),
      getWorkspaceRecords(true),
    ]);
    const firstIds = items
      .filter((r) => reportStage(r) === 'first' && r.question_id)
      .map((r) => r.question_id);
    const firstRecords = firstIds.length
      ? await getQuestionsByIds('1', firstIds)
      : [];
    setReports(items);
    setReportRecords([...active, ...deleted, ...firstRecords]);
    setSelectedReportId(null);
    setReportsError('');
    reportsDialog.current?.showModal();
  });
}

export async function openFirstExamReport(
  workspace: WorkspaceController,
  record: WorkspaceRecord,
  report: AdminReport,
) {
  const { openFirstExamRecord, reportsDialog, run, setEditingReportId } =
    workspace;

  await run('一次問題を取得しています…', async () => {
    const item = await getFirstExamQuestion(record.question_id);
    if (item.deleted_at)
      throw new Error(
        '削除済みの一次問題です。削除済み一覧から復元してから編集してください。',
      );
    openFirstExamRecord(item);
    setEditingReportId(report.report_id);
    reportsDialog.current?.close();
  });
}
