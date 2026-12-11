import { saveButtonLabel } from '../../importWorkspaceExport';
import { WorkspaceButton } from './WorkspaceControls';

import { formatEraYear } from '../../../../utils/era';
import { SAVE_MESSAGE } from '../workspaceModel';
import type { WorkspaceController } from '../workspaceTypes';

export default function WorkspaceEditorHeading({
  workspace,
}: {
  workspace: Pick<
    WorkspaceController,
    | 'busy'
    | 'candidate'
    | 'editorHeading'
    | 'question'
    | 'register'
    | 'registered'
    | 'removeQuestion'
    | 'setQuestionPreview'
  >;
}) {
  const {
    busy,
    candidate,
    editorHeading,
    question,
    register,
    registered,
    removeQuestion,
    setQuestionPreview,
  } = workspace;
  if (!candidate || !question) return null;
  return (
    <div className="import-editor-heading">
      <h2 ref={editorHeading} tabIndex={-1}>
        問題{question.number}
      </h2>
      <span>
        {candidate.first_exam ? '1次試験・' : ''}
        {question.grade}級・{formatEraYear(question.year)}
        {candidate.first_exam?.period ? `・${candidate.first_exam.period}` : ''}
      </span>
      <strong
        className={registered ? 'import-status-done' : 'import-status-pending'}
      >
        {candidate.deleted
          ? '削除済み（出題対象外）'
          : registered
            ? '✓ DB保存済み'
            : candidate.expected_id
              ? '未保存の変更あり'
              : '新規・未保存'}
      </strong>
      <div className="import-top-actions">
        <WorkspaceButton
          type="button"
          variant="secondary"
          disabled={Boolean(busy)}
          onClick={() => setQuestionPreview(true)}
        >
          プレビュー
        </WorkspaceButton>
        <WorkspaceButton
          type="button"
          variant="primary"
          disabled={candidate.deleted || registered || Boolean(busy)}
          onClick={() => void register()}
        >
          {saveButtonLabel(busy === SAVE_MESSAGE, registered, true)}
        </WorkspaceButton>
        <WorkspaceButton
          type="button"
          variant="secondary"
          className="import-delete-saved"
          disabled={Boolean(busy) || candidate.deleted}
          onClick={() => removeQuestion(candidate.key)}
        >
          問題を削除
        </WorkspaceButton>
      </div>
    </div>
  );
}
