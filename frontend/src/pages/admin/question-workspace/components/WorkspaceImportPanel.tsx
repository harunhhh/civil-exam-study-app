import { WorkspaceButton } from './WorkspaceControls';

import type { WorkspaceController } from '../workspaceTypes';

export default function WorkspaceImportPanel({
  workspace,
}: {
  workspace: Pick<
    WorkspaceController,
    | 'busy'
    | 'candidate'
    | 'csvChanged'
    | 'csvReceipt'
    | 'csvStatus'
    | 'data'
    | 'importDialog'
    | 'mode'
    | 'openRecords'
    | 'pdfChanged'
    | 'pdfReceipt'
    | 'pdfStatus'
    | 'prepareCsvExport'
    | 'saved'
    | 'setImportExamStage'
  >;
}) {
  const {
    busy,
    candidate,
    csvChanged,
    csvReceipt,
    csvStatus,
    data,
    importDialog,
    mode,
    openRecords,
    pdfChanged,
    pdfReceipt,
    pdfStatus,
    prepareCsvExport,
    saved,
    setImportExamStage,
  } = workspace;

  return (
    <details className="quiz-card import-receipts" open>
      <summary>
        {mode === 'add' ? '取り込みファイル' : '登録済みの問題'}
      </summary>
      {mode === 'edit' && (
        <WorkspaceButton
          type="button"
          variant="primary"
          disabled={Boolean(busy)}
          onClick={() => void openRecords('active')}
        >
          問題を選んで編集
        </WorkspaceButton>
      )}
      <WorkspaceButton
        type="button"
        variant="primary"
        disabled={Boolean(busy)}
        onClick={() => {
          if (candidate?.first_exam) {
            setImportExamStage('first');
          } else if (candidate) {
            setImportExamStage('second');
          }
          importDialog.current?.showModal();
        }}
      >
        {mode === 'add' ? 'CSV・PDFを取り込む' : 'PDFから画像を取り込む'}
      </WorkspaceButton>
      <p
        className={
          csvReceipt && !csvChanged
            ? 'import-status-done'
            : 'import-status-pending'
        }
      >
        {csvStatus}
      </p>
      {csvReceipt && (
        <small>
          {csvReceipt.total}大問中 {csvReceipt.count}問読込／対象外
          {csvReceipt.skipped}問<br />
          {csvReceipt.question.name}
          <br />
          {csvReceipt.answer.name}
        </small>
      )}
      <p
        className={
          pdfReceipt && !pdfChanged
            ? 'import-status-done'
            : 'import-status-pending'
        }
      >
        PDF：{pdfStatus}
      </p>
      <small>
        DB保存済み：
        {data?.candidates.filter(
          (row) => !row.deleted && saved.includes(row.key),
        ).length ?? 0}{' '}
        / {data?.candidates.filter((row) => !row.deleted).length ?? 0}問
      </small>
      <WorkspaceButton
        type="button"
        variant="secondary"
        disabled={
          Boolean(busy) || !data?.candidates.some((row) => !row.deleted)
        }
        onClick={() => void prepareCsvExport()}
      >
        CSV出力
      </WorkspaceButton>
      <small>編集中の全問を出力（削除済み・対象外を除く）</small>
    </details>
  );
}
