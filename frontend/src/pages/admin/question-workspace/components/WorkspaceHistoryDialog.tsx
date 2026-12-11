import { candidateFromRecord } from '../../../../api/importWorkspace';
import { ImportQuestionPreview } from '../../ImportImageTools';
import WorkspaceHistoryList from '../../WorkspaceHistoryList';
import { snapshotFromHistory } from '../../workspaceBackup';
import { WorkspaceButton } from './WorkspaceControls';
import WorkspaceDialogHeader from './WorkspaceDialogHeader';

import { formatEraYear } from '../../../../utils/era';
import { messageOf, preparePreview } from '../workspaceModel';
import type { WorkspaceController } from '../workspaceTypes';
import { formatDateTime } from '../../../../utils/datetime.ts';

export default function WorkspaceHistoryDialog({
  workspace,
}: {
  workspace: Pick<
    WorkspaceController,
    | 'backup'
    | 'gallery'
    | 'history'
    | 'historyDialog'
    | 'historyError'
    | 'historyGallery'
    | 'historyPreview'
    | 'historyPreviewId'
    | 'loadRevision'
    | 'registrationDate'
    | 'restoreHistorySelection'
    | 'restoreSnapshot'
    | 'revisionPage'
    | 'setHistoryError'
    | 'setHistoryGallery'
    | 'setHistoryPreview'
    | 'setHistoryPreviewId'
    | 'setRevisionPage'
  >;
}) {
  const {
    backup,
    gallery,
    history,
    historyDialog,
    historyError,
    historyGallery,
    historyPreview,
    historyPreviewId,
    loadRevision,
    registrationDate,
    restoreHistorySelection,
    restoreSnapshot,
    revisionPage,
    setHistoryError,
    setHistoryGallery,
    setHistoryPreview,
    setHistoryPreviewId,
    setRevisionPage,
  } = workspace;

  return (
    <dialog
      ref={historyDialog}
      className="paired-files-dialog workspace-records-dialog"
      aria-labelledby="workspace-history-title"
    >
      <WorkspaceDialogHeader
        titleId="workspace-history-title"
        title={<>編集履歴</>}
        closeLabel="履歴を閉じる"
        onClose={() => historyDialog.current?.close()}
      />
      <p>履歴を編集欄へ戻せます。DBへの反映は保存時に行います。</p>
      <div className="workspace-records-columns">
        <div className="workspace-records-list">
          <h3>このブラウザの下書き</h3>
          {historyError && <p role="alert">{historyError}</p>}
          <WorkspaceHistoryList
            entries={backup?.history ?? []}
            previewId={historyPreviewId}
            onPreview={(row, entry) => {
              try {
                if (!backup) return;
                const snapshot = snapshotFromHistory(backup, entry);
                setHistoryGallery(snapshot.gallery);
                setHistoryPreview(row);
                setHistoryPreviewId(`${entry.savedAt}:${row.key}`);
                setHistoryError('');
              } catch (reason) {
                setHistoryError(messageOf(reason));
              }
            }}
            onRestore={(entry, keys) => restoreHistorySelection(entry, keys)}
            onRestoreAll={(entry) => {
              if (
                !backup ||
                !window.confirm('この時点の作業全体を編集欄へ戻しますか？')
              )
                return;
              try {
                restoreSnapshot(snapshotFromHistory(backup, entry));
                historyDialog.current?.close();
              } catch (reason) {
                setHistoryError(messageOf(reason));
              }
            }}
          />
          <h3>この問題の保存履歴</h3>
          {history
            .slice(revisionPage * 8, (revisionPage + 1) * 8)
            .map((item) => (
              <article key={item.id}>
                <WorkspaceButton
                  type="button"
                  className="workspace-record-select"
                  aria-pressed={historyPreviewId === `db:${item.id}`}
                  onClick={() => {
                    setHistoryGallery(gallery);
                    setHistoryPreview(candidateFromRecord(item.snapshot));
                    setHistoryPreviewId(`db:${item.id}`);
                  }}
                >
                  <span>
                    <strong>
                      {item.snapshot.grade}級・
                      {formatEraYear(item.snapshot.year)}・問題
                      {item.snapshot.number}
                    </strong>
                    <small>{registrationDate(item.snapshot.created_at)}</small>
                    {formatDateTime(item.created_at)}・
                    {item.operation === 'save'
                      ? '保存前'
                      : item.operation === 'delete'
                        ? '削除前'
                        : '復元前'}
                  </span>
                </WorkspaceButton>
                <WorkspaceButton
                  type="button"
                  variant="secondary"
                  onClick={() => loadRevision(item)}
                >
                  この問題を編集欄へ戻す
                </WorkspaceButton>
              </article>
            ))}
          {history.length > 8 && (
            <nav
              className="workspace-history-pagination"
              aria-label="保存履歴のページ"
            >
              <WorkspaceButton
                type="button"
                variant="secondary"
                disabled={!revisionPage}
                onClick={() => setRevisionPage((page) => page - 1)}
              >
                前へ
              </WorkspaceButton>
              <span>
                {revisionPage + 1} / {Math.ceil(history.length / 8)}ページ
              </span>
              <WorkspaceButton
                type="button"
                variant="secondary"
                disabled={(revisionPage + 1) * 8 >= history.length}
                onClick={() => setRevisionPage((page) => page + 1)}
              >
                次へ
              </WorkspaceButton>
            </nav>
          )}
          {!history.length && <p>保存履歴はまだありません。</p>}
        </div>
        <aside
          className="workspace-record-preview"
          aria-label="履歴のプレビュー"
        >
          {historyPreview ? (
            <ImportQuestionPreview
              workspaceControls
              key={historyPreviewId}
              candidate={preparePreview(historyPreview)}
              gallery={historyGallery}
              inline
              onClose={() => {}}
            />
          ) : (
            <p>左側の履歴の問題を選ぶとプレビューを表示します。</p>
          )}
        </aside>
      </div>
    </dialog>
  );
}
