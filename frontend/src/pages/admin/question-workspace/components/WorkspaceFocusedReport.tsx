import WorkspaceSelect from '../../WorkspaceSelect';
import { reportTargetTitle } from '../../reportDisplay';
import type { SecondExamEditorContext } from '../workspaceTypes';
import { WorkspaceButton } from './WorkspaceControls';
import { formatDateTime } from '../../../../utils/datetime.ts';

export default function WorkspaceFocusedReport({
  workspace,
}: {
  workspace: SecondExamEditorContext;
}) {
  const {
    candidate,
    question,
    displayedReport,
    displayedReportContent,
    availableReports,
    busy,
    setEditingReportId,
    saved,
    markReportResolved,
  } = workspace;
  if (!candidate || !question) return null;
  return (
    <section className="workspace-report-detail is-compact">
      <div className="workspace-report-heading">
        <strong>
          報告 #{displayedReport.report_id}・
          {displayedReport.status === 'resolved' ? '対応済み' : '未対応'}
        </strong>
        <small>
          {formatDateTime(displayedReport.reported_at)} ／{' '}
          {reportTargetTitle(displayedReport.content, question)} ／{' '}
          {displayedReportContent!.categories}
        </small>
        <div className="workspace-report-actions">
          {availableReports.length > 1 && (
            <WorkspaceSelect
              label="選択肢"
              aria-label="表示する報告"
              value={displayedReport.report_id}
              disabled={Boolean(busy)}
              onValueChange={(value) => setEditingReportId(Number(value))}
            >
              {!availableReports.some(
                (row) => row.report_id === displayedReport.report_id,
              ) && (
                <option value={displayedReport.report_id}>
                  報告 #{displayedReport.report_id}
                  （対応済み）
                </option>
              )}
              {availableReports.map((row) => (
                <option key={row.report_id} value={row.report_id}>
                  報告 #{row.report_id}
                </option>
              ))}
            </WorkspaceSelect>
          )}
          {displayedReport.status !== 'resolved' && (
            <WorkspaceButton
              type="button"
              variant="secondary"
              disabled={Boolean(busy) || !saved.includes(candidate.key)}
              onClick={() => void markReportResolved(displayedReport.report_id)}
            >
              対応済みにする
            </WorkspaceButton>
          )}
        </div>
      </div>
      <p className="import-preserve-text">{displayedReportContent!.detail}</p>
      {displayedReport.status !== 'resolved' &&
        !saved.includes(candidate.key) && (
          <small>編集内容を保存してから対応済みにできます。</small>
        )}
    </section>
  );
}
