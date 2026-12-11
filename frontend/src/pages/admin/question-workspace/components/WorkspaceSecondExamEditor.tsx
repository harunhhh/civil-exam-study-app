import { reportTargetTitle } from '../../reportDisplay';
import { WorkspaceButton } from './WorkspaceControls';
import WorkspaceFocusedReport from './WorkspaceFocusedReport';
import WorkspaceQuestionBody from './WorkspaceQuestionBody';
import WorkspaceQuestionIdentity from './WorkspaceQuestionIdentity';
import WorkspaceQuestionSettings from './WorkspaceQuestionSettings';
import WorkspaceSubquestionEditor from './WorkspaceSubquestionEditor';
import WorkspaceSubquestionNavigation from './WorkspaceSubquestionNavigation';
import { Message } from '../../../../components/ui';

import type { WorkspaceController } from '../workspaceTypes';

export default function WorkspaceSecondExamEditor({
  workspace,
}: {
  workspace: Pick<
    WorkspaceController,
    | 'activeAnswer'
    | 'activeSub'
    | 'addBlank'
    | 'addImages'
    | 'addSubQuestion'
    | 'availableReports'
    | 'busy'
    | 'candidate'
    | 'displayedReport'
    | 'displayedReportContent'
    | 'editingReport'
    | 'focusedTarget'
    | 'format'
    | 'groups'
    | 'imageBlank'
    | 'imageBlanks'
    | 'markReportResolved'
    | 'metadata'
    | 'metadataError'
    | 'numberedGallery'
    | 'openReports'
    | 'placeImage'
    | 'question'
    | 'removePart'
    | 'reportsError'
    | 'saved'
    | 'selectedImage'
    | 'setCrop'
    | 'setEditingReportId'
    | 'setExplanationImageLabel'
    | 'setImagePreview'
    | 'setSubNumber'
    | 'update'
    | 'updateBlank'
    | 'updateQuestion'
  >;
}) {
  const {
    busy,
    candidate,
    displayedReport,
    editingReport,
    focusedTarget,
    metadataError,
    openReports,
    question,
    reportsError,
    setEditingReportId,
  } = workspace;
  if (!candidate || !question) return null;
  return (
    <>
      {candidate.expected_id && (
        <p className="paired-warning">
          {candidate.deleted
            ? '編集・保存を再開するには、先に復元してください。'
            : '登録済み問題を更新します。'}
          既存の画像は保持され、ここで配置した画像が追加されます。
        </p>
      )}
      {metadataError && (
        <p className="paired-warning">
          分類を取得できませんでした：{metadataError}
          。CSVを読み込むか、画面を開き直してください。
        </p>
      )}
      {focusedTarget && (
        <div className="workspace-report-focus">
          <span>
            報告対象：
            {reportTargetTitle(editingReport!.content, question)}
            の小問を表示中
          </span>
          <WorkspaceButton
            type="button"
            variant="secondary"
            disabled={Boolean(busy)}
            onClick={() => setEditingReportId(null)}
          >
            全小問を表示
          </WorkspaceButton>
        </div>
      )}
      <WorkspaceSubquestionNavigation workspace={workspace} />
      <fieldset
        className="edit-content-fieldset"
        disabled={Boolean(busy) || candidate.deleted}
      >
        {candidate.key.startsWith('manual:') && !candidate.expected_id && (
          <WorkspaceQuestionIdentity workspace={workspace} />
        )}
        <WorkspaceQuestionSettings workspace={workspace} />
        {reportsError && (
          <Message tone="error">
            報告を取得できませんでした：{reportsError}
            <WorkspaceButton type="button" onClick={() => void openReports()}>
              再読み込み
            </WorkspaceButton>
          </Message>
        )}
        {displayedReport && <WorkspaceFocusedReport workspace={workspace} />}
        <div className="import-question-columns">
          <WorkspaceQuestionBody workspace={workspace} />
          <WorkspaceSubquestionEditor workspace={workspace} />
        </div>
      </fieldset>
    </>
  );
}
