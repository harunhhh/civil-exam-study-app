import { saveWorkspaceBackup } from '../../workspaceBackup';
import { WorkspaceButton } from './WorkspaceControls';

import type { WorkspaceController } from '../workspaceTypes';
import { formatDateTime } from '../../../../utils/datetime.ts';

export default function WorkspaceRecoveryPanel({
  workspace,
}: {
  workspace: Pick<
    WorkspaceController,
    | 'currentUser'
    | 'recovery'
    | 'resetAllWorkspace'
    | 'restoreSnapshot'
    | 'setBackup'
    | 'setBackupError'
    | 'setNotice'
    | 'setRecovery'
  >;
}) {
  const {
    currentUser,
    recovery,
    resetAllWorkspace,
    restoreSnapshot,
    setBackup,
    setBackupError,
    setNotice,
    setRecovery,
  } = workspace;
  if (!recovery) return null;
  return (
    <section className="quiz-card workspace-recovery" role="status">
      <p>
        前回の下書き（
        {formatDateTime(recovery.savedAt)}
        ）があります。画像配置も復元できます。
      </p>
      <WorkspaceButton
        type="button"
        variant="primary"
        onClick={() => restoreSnapshot(recovery.current)}
      >
        前回の作業を復元
      </WorkspaceButton>
      <WorkspaceButton
        type="button"
        variant="secondary"
        onClick={() => {
          if (currentUser && recovery)
            void saveWorkspaceBackup(currentUser.id, recovery.current, true)
              .then(setBackup)
              .catch(() =>
                setBackupError('前回の下書きの履歴保存に失敗しました。'),
              );
          resetAllWorkspace(false);
          setRecovery(null);
          setNotice(
            '新しい作業を開始します。以前の下書きは履歴から確認できます。',
          );
        }}
      >
        新しく開始
      </WorkspaceButton>
    </section>
  );
}
