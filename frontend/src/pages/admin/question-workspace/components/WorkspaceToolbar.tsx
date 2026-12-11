import { WorkspaceButton } from './WorkspaceControls';

import type { WorkspaceController } from '../workspaceTypes';
import { formatTime } from '../../../../utils/datetime.ts';

export default function WorkspaceToolbar({
  workspace,
}: {
  workspace: Pick<
    WorkspaceController,
    | 'backup'
    | 'backupError'
    | 'backupReady'
    | 'busy'
    | 'checkpoint'
    | 'closedTabs'
    | 'filesReading'
    | 'mode'
    | 'openHistory'
    | 'openRecords'
    | 'openReports'
    | 'reopenClosedTab'
    | 'resetAllWorkspace'
    | 'setClassificationOpen'
    | 'setMode'
    | 'setNotice'
  >;
}) {
  const {
    backup,
    backupError,
    backupReady,
    busy,
    checkpoint,
    closedTabs,
    filesReading,
    mode,
    openHistory,
    openRecords,
    openReports,
    reopenClosedTab,
    resetAllWorkspace,
    setClassificationOpen,
    setMode,
    setNotice,
  } = workspace;

  return (
    <div
      className="workspace-mode-tabs"
      role="group"
      aria-label="問題追加と編集の切り替え"
    >
      <WorkspaceButton
        type="button"
        variant="secondary"
        aria-pressed={mode === 'add'}
        onClick={() => setMode('add')}
      >
        問題追加
      </WorkspaceButton>
      <WorkspaceButton
        type="button"
        variant="secondary"
        aria-pressed={mode === 'edit'}
        onClick={() => {
          setMode('edit');
          void openRecords('active');
        }}
      >
        問題編集
      </WorkspaceButton>
      <WorkspaceButton
        type="button"
        variant="secondary"
        disabled={Boolean(busy)}
        onClick={() => void openRecords('deleted')}
      >
        削除済み一覧
      </WorkspaceButton>
      <WorkspaceButton
        type="button"
        variant="secondary"
        disabled={Boolean(busy)}
        onClick={() => void openHistory()}
      >
        履歴
      </WorkspaceButton>
      <WorkspaceButton
        type="button"
        variant="secondary"
        disabled={Boolean(busy)}
        onClick={() => void openReports()}
      >
        報告一覧
      </WorkspaceButton>
      <WorkspaceButton
        type="button"
        variant="secondary"
        disabled={Boolean(busy) || filesReading > 0}
        onClick={() => {
          checkpoint();
          setClassificationOpen(true);
        }}
      >
        分類編集
      </WorkspaceButton>
      <WorkspaceButton
        type="button"
        variant="secondary"
        className="import-reset-button"
        disabled={Boolean(busy)}
        onClick={() => {
          if (
            window.confirm(
              '現在の問題編集や画像追加の内容を初期化して、はじめからやり直しますか？（直前の内容は履歴から復元できます）',
            )
          ) {
            resetAllWorkspace(true);
            setNotice('作業内容と画像を初期化しました。');
          }
        }}
        title="問題編集や画像追加の内容をリセットして初めからやり直します"
      >
        リセット
      </WorkspaceButton>
      <WorkspaceButton
        type="button"
        variant="secondary"
        disabled={Boolean(busy) || !closedTabs.length}
        onClick={reopenClosedTab}
      >
        閉じたタブを戻す（{closedTabs.length}）
      </WorkspaceButton>
      <small role="status">
        {backupError ||
          (!backupReady
            ? '作業履歴をロード中…'
            : backup
              ? `下書き自動保存：${formatTime(backup.savedAt)}`
              : '入力内容はこのブラウザに自動保存します。')}
      </small>
    </div>
  );
}
