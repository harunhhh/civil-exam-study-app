import { WorkspaceButton } from './WorkspaceControls';

import type { WorkspaceController } from '../workspaceTypes';

export default function WorkspaceRecordActions({
  workspace,
}: {
  workspace: Pick<
    WorkspaceController,
    | 'busy'
    | 'firstExamRecords'
    | 'matchesFirstExam'
    | 'matchesRecord'
    | 'openFilteredRecords'
    | 'openSelectedRecords'
    | 'records'
    | 'selectedRecords'
    | 'setSelectedRecords'
  >;
}) {
  const {
    busy,
    firstExamRecords,
    matchesFirstExam,
    matchesRecord,
    openFilteredRecords,
    openSelectedRecords,
    records,
    selectedRecords,
    setSelectedRecords,
  } = workspace;

  return (
    <div
      className="workspace-record-actions"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '0.5rem',
      }}
    >
      <div
        className="workspace-record-action-buttons"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          flexWrap: 'wrap',
        }}
      >
        <WorkspaceButton
          type="button"
          variant="secondary"
          disabled={
            Boolean(busy) ||
            (!records.some(matchesRecord) &&
              !firstExamRecords.some(matchesFirstExam))
          }
          onClick={openFilteredRecords}
        >
          表示中の全
          {records.filter(matchesRecord).length +
            firstExamRecords.filter(matchesFirstExam).length}
          問をタブに追加
        </WorkspaceButton>
        <WorkspaceButton
          type="button"
          variant="primary"
          disabled={Boolean(busy) || !selectedRecords.length}
          onClick={openSelectedRecords}
        >
          選択した{selectedRecords.length}問をタブに追加
        </WorkspaceButton>
        <WorkspaceButton
          type="button"
          variant="secondary"
          disabled={!selectedRecords.length}
          onClick={() => setSelectedRecords([])}
        >
          選択を解除
        </WorkspaceButton>
        <small>
          行を押してプレビューを確認し、１問だけ追加できます。まとめて追加する場合は左のチェックを使います。
        </small>
        <small>絞り込みを変えても選択を保持します。</small>
        <small>開いている問題は重複させず、未保存の編集を保持します。</small>
      </div>
    </div>
  );
}
