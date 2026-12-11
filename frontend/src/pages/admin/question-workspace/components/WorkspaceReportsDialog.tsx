import { candidateFromRecord } from '../../../../api/importWorkspace';
import FilterSelect from '../../../../components/FilterSelect';
import { ImportQuestionPreview } from '../../ImportImageTools';
import {
  reportDisplay,
  reportMatchesRecord,
  reportPreviewCandidate,
  reportStage,
  reportTarget,
  reportTargetTitle,
} from '../../reportDisplay';
import { WorkspaceButton } from './WorkspaceControls';
import WorkspaceDialogHeader from './WorkspaceDialogHeader';

import { formatEraYear } from '../../../../utils/era';
import { preparePreview } from '../workspaceModel';
import type { WorkspaceController } from '../workspaceTypes';
import { formatDateTime } from '../../../../utils/datetime.ts';

export default function WorkspaceReportsDialog({
  workspace,
}: {
  workspace: Pick<
    WorkspaceController,
    | 'busy'
    | 'openFirstExamReport'
    | 'openRecord'
    | 'reportExamType'
    | 'reportRecords'
    | 'reportStatus'
    | 'reportedRecord'
    | 'reports'
    | 'reportsDialog'
    | 'restoreRecord'
    | 'selectedReport'
    | 'selectedReportId'
    | 'setEditingReportId'
    | 'setExplanationImageLabel'
    | 'setMode'
    | 'setReportExamType'
    | 'setReportStatus'
    | 'setSelectedReportId'
    | 'setSubNumber'
  >;
}) {
  const {
    busy,
    openFirstExamReport,
    openRecord,
    reportExamType,
    reportRecords,
    reportStatus,
    reportedRecord,
    reports,
    reportsDialog,
    restoreRecord,
    selectedReport,
    selectedReportId,
    setEditingReportId,
    setExplanationImageLabel,
    setMode,
    setReportExamType,
    setReportStatus,
    setSelectedReportId,
    setSubNumber,
  } = workspace;

  return (
    <dialog
      ref={reportsDialog}
      className="paired-files-dialog workspace-records-dialog"
      aria-labelledby="workspace-reports-title"
    >
      <WorkspaceDialogHeader
        titleId="workspace-reports-title"
        title={<>報告一覧</>}
        closeLabel="報告一覧を閉じる"
        onClose={() => reportsDialog.current?.close()}
      />
      <FilterSelect
        label="対応状況"
        value={reportStatus}
        onChange={(value) => {
          setReportStatus(value);
          setSelectedReportId(null);
        }}
        options={[
          { value: 'open', label: '未対応' },
          { value: 'resolved', label: '対応済み' },
          { value: '', label: 'すべて' },
        ]}
      />
      <FilterSelect
        label="試験種別"
        value={reportExamType}
        onChange={(value) => {
          setReportExamType(value as '' | 'first' | 'second');
          setSelectedReportId(null);
        }}
        options={[
          { value: '', label: '1次・2次' },
          { value: 'second', label: '2次試験（記述・穴埋め）' },
          { value: 'first', label: '1次試験（4択問題）' },
        ]}
      />
      <div className="workspace-records-columns">
        <div className="workspace-records-list">
          {reports
            .filter(
              (row) =>
                (!reportStatus || row.status === reportStatus) &&
                (!reportExamType || reportStage(row) === reportExamType),
            )
            .map((report) => {
              const record = reportRecords.find((row) =>
                reportMatchesRecord(report, row),
              );
              return (
                <article key={report.report_id}>
                  <WorkspaceButton
                    type="button"
                    className="workspace-record-select"
                    aria-pressed={selectedReportId === report.report_id}
                    onClick={() => setSelectedReportId(report.report_id)}
                  >
                    <strong>
                      {record
                        ? `${record.grade}級・${formatEraYear(record.year)}・問題${record.number}・${reportTargetTitle(report.content, record)}${record.deleted_at ? '（削除済み）' : ''}`
                        : '対象問題を取得できません'}
                    </strong>
                    <small>
                      {formatDateTime(report.reported_at)}・
                      {report.status === 'resolved' ? '対応済み' : '未対応'}
                    </small>
                    <small>{reportDisplay(report.content).detail}</small>
                  </WorkspaceButton>
                </article>
              );
            })}
          {!reports.some(
            (row) =>
              (!reportStatus || row.status === reportStatus) &&
              (!reportExamType || reportStage(row) === reportExamType),
          ) && <p>対象の報告はありません。</p>}
        </div>
        <aside
          className="workspace-record-preview"
          aria-label="報告された問題のプレビュー"
        >
          {selectedReport ? (
            <>
              <div className="workspace-report-detail">
                <h3>報告 #{selectedReport.report_id}</h3>
                <p>
                  {formatDateTime(selectedReport.reported_at)} ／{' '}
                  {reportedRecord
                    ? reportTargetTitle(selectedReport.content, reportedRecord)
                    : reportDisplay(selectedReport.content).target}{' '}
                  ／ {reportDisplay(selectedReport.content).categories}
                </p>
                <p className="import-preserve-text">
                  {reportDisplay(selectedReport.content).detail}
                </p>
              </div>
              {reportedRecord ? (
                <>
                  <WorkspaceButton
                    type="button"
                    variant="primary"
                    disabled={Boolean(busy)}
                    onClick={() => {
                      if (reportedRecord.exam_type === 'first') {
                        void openFirstExamReport(
                          reportedRecord,
                          selectedReport,
                        );
                        return;
                      }
                      if (reportedRecord.deleted_at) {
                        void restoreRecord(
                          candidateFromRecord(reportedRecord),
                        ).then((restored) => {
                          if (!restored) return;
                          setMode('edit');
                          setEditingReportId(selectedReport.report_id);
                          const target = reportTarget(
                            selectedReport.content,
                            reportedRecord,
                          );
                          setSubNumber(target?.subNumber ?? null);
                          setExplanationImageLabel(target?.label ?? '');
                          reportsDialog.current?.close();
                        });
                      } else {
                        openRecord(reportedRecord, selectedReport);
                        reportsDialog.current?.close();
                      }
                    }}
                  >
                    {reportedRecord.deleted_at
                      ? 'この問題を復元して編集する'
                      : 'この問題を選んで編集する'}
                  </WorkspaceButton>
                  <ImportQuestionPreview
                    workspaceControls
                    key={selectedReport.report_id}
                    candidate={preparePreview(
                      reportPreviewCandidate(
                        candidateFromRecord(reportedRecord),
                        selectedReport.content,
                      ),
                    )}
                    initialLabel={
                      reportTarget(selectedReport.content, reportedRecord)
                        ?.label
                    }
                    gallery={[]}
                    inline
                    onClose={() => {}}
                  />
                </>
              ) : (
                <p>対象問題を取得できないため編集できません。</p>
              )}
            </>
          ) : (
            <p>左側の報告を選ぶと、対象の問題をプレビューできます。</p>
          )}
        </aside>
      </div>
    </dialog>
  );
}
