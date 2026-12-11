import FilterSelect from '../../../../components/FilterSelect';
import { groupFilterYears } from '../../../../components/filterOptions';
import { downloadCsvFiles } from '../../importWorkspaceExport';
import { WorkspaceButton } from './WorkspaceControls';
import WorkspaceDialogHeader from './WorkspaceDialogHeader';

import type { WorkspaceController } from '../workspaceTypes';

export default function WorkspaceExportDialog({
  workspace,
}: {
  workspace: Pick<
    WorkspaceController,
    | 'busy'
    | 'csvExport'
    | 'data'
    | 'exportDialog'
    | 'exportYear'
    | 'prepareCsvExport'
  >;
}) {
  const { busy, csvExport, data, exportDialog, exportYear, prepareCsvExport } =
    workspace;

  return (
    <dialog
      ref={exportDialog}
      className="import-csv-export-dialog"
      aria-labelledby="csv-export-title"
    >
      <WorkspaceDialogHeader
        titleId="csv-export-title"
        title="CSV出力"
        closeText="閉じる"
        closeVariant="secondary"
        onClose={() => exportDialog.current?.close()}
      />
      <FilterSelect
        label="出力する年度"
        value={exportYear}
        disabled={Boolean(busy)}
        onChange={(value) => void prepareCsvExport(value)}
        options={[{ value: '', label: '全年度' }]}
        groups={groupFilterYears(
          (data?.candidates ?? [])
            .filter((row) => !row.deleted)
            .map((row) => row.question.year),
        )}
        searchLabel="年度・西暦で検索"
      />
      {csvExport && (
        <>
          <p className="import-export-count">
            {csvExport.question_count}大問・{csvExport.answer_count}解答
          </p>
          <p>ダウンロードするCSVを選んでください。</p>
          <div className="import-export-downloads">
            <WorkspaceButton
              type="button"
              variant="secondary"
              disabled={Boolean(busy)}
              onClick={() => downloadCsvFiles(csvExport, 'question')}
            >
              問題のみ
            </WorkspaceButton>
            <WorkspaceButton
              type="button"
              variant="secondary"
              disabled={Boolean(busy)}
              onClick={() => downloadCsvFiles(csvExport, 'answer')}
            >
              答えのみ
            </WorkspaceButton>
            <WorkspaceButton
              type="button"
              variant="primary"
              disabled={Boolean(busy)}
              onClick={() => downloadCsvFiles(csvExport, 'both')}
            >
              問題と答えの両方
            </WorkspaceButton>
          </div>
          <p className="chart-footnote">
            保存前の編集も含みます。両方を選ぶと2ファイルを保存します。ブラウザから確認された場合は複数ファイルのダウンロードを許可してください。元CSV・DBは変更しません。
          </p>
          {(csvExport.image_files.length > 0 ||
            csvExport.warnings.length > 0) && (
            <p className="chart-footnote">
              画像参照{csvExport.image_files.length}件・確認事項
              {csvExport.warnings.length}件。 画像本体はCSVに含まれません。
              <WorkspaceButton
                type="button"
                variant="secondary"
                onClick={() =>
                  window.alert(
                    [
                      ...csvExport.warnings,
                      ...(csvExport.image_files.length
                        ? ['画像の参照名', ...csvExport.image_files]
                        : []),
                    ].join('\n'),
                  )
                }
              >
                詳細を見る
              </WorkspaceButton>
            </p>
          )}
        </>
      )}
    </dialog>
  );
}
