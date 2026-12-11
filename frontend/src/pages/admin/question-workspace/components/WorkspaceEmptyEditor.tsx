import { WorkspaceButton } from './WorkspaceControls';

import type { WorkspaceController } from '../workspaceTypes';

export default function WorkspaceEmptyEditor({
  workspace,
}: {
  workspace: Pick<
    WorkspaceController,
    'busy' | 'editorHeading' | 'openCreateQuestionChoice'
  >;
}) {
  const { busy, editorHeading, openCreateQuestionChoice } = workspace;

  return (
    <details className="quiz-card workspace-instructions" open>
      <summary ref={editorHeading} tabIndex={-1}>
        問題を取り込むか、新規作成してください
      </summary>
      <p>
        CSV・PDFは左のボタンから取り込めます。手入力する場合は「＋
        新規」で問題を追加してください。
      </p>
      <WorkspaceButton
        type="button"
        variant="primary"
        disabled={Boolean(busy)}
        onClick={openCreateQuestionChoice}
      >
        新しい問題を作成
      </WorkspaceButton>
    </details>
  );
}
