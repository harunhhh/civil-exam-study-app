import { WorkspaceButton } from './WorkspaceControls';

import type { WorkspaceController } from '../workspaceTypes';

export default function WorkspaceSingleRecordAction({
  workspace,
}: {
  workspace: Pick<
    WorkspaceController,
    | 'addRecordsToTabs'
    | 'busy'
    | 'candidateFromFirstExam'
    | 'firstExamPreview'
    | 'recordPreview'
  >;
}) {
  const {
    addRecordsToTabs,
    busy,
    candidateFromFirstExam,
    firstExamPreview,
    recordPreview,
  } = workspace;

  return (
    <div className="workspace-record-action-buttons workspace-preview-actions">
      <WorkspaceButton
        type="button"
        variant="primary"
        disabled={Boolean(busy)}
        onClick={() => {
          if (firstExamPreview)
            addRecordsToTabs([candidateFromFirstExam(firstExamPreview)]);
          else if (recordPreview) addRecordsToTabs([recordPreview]);
        }}
      >
        この問題だけをタブに追加
      </WorkspaceButton>
      <small>
        チェックした問題とは別に、プレビュー中の１問だけ追加します。
      </small>
    </div>
  );
}
