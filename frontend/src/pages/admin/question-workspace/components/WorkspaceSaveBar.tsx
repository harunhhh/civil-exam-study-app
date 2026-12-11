import { saveButtonLabel } from '../../importWorkspaceExport';
// プレビュー・保存は、ほかの画面と同じ共通の Button にする（A8）
import { Button } from '../../../../components/ui';

import { SAVE_MESSAGE } from '../workspaceModel';
import type { WorkspaceController } from '../workspaceTypes';

export default function WorkspaceSaveBar({
  workspace,
}: {
  workspace: Pick<
    WorkspaceController,
    | 'busy'
    | 'candidate'
    | 'question'
    | 'register'
    | 'registered'
    | 'setQuestionPreview'
  >;
}) {
  const {
    busy,
    candidate,
    question,
    register,
    registered,
    setQuestionPreview,
  } = workspace;

  return (
    <footer className="paired-register">
      <span>
        {candidate
          ? `問題${question?.number} ／ 配置した画像 ${candidate.attachments.length}か所`
          : '読込・抽出だけではDBに保存されません。'}
      </span>
      <div>
        <Button
          type="button"
          variant="secondary"
          disabled={!candidate || Boolean(busy)}
          onClick={() => setQuestionPreview(true)}
        >
          プレビュー
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={
            !candidate || candidate.deleted || registered || Boolean(busy)
          }
          onClick={() => void register()}
        >
          {saveButtonLabel(busy === SAVE_MESSAGE, registered)}
        </Button>
      </div>
    </footer>
  );
}
