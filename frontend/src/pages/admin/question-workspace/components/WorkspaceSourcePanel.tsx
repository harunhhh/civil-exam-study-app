import LocalImage from '../../../../components/LocalImage';

import type { WorkspaceController } from '../workspaceTypes';
import WorkspaceImageGallery from './WorkspaceImageGallery';
import WorkspaceImportPanel from './WorkspaceImportPanel';
import WorkspaceRecoveryPanel from './WorkspaceRecoveryPanel';

export default function WorkspaceSourcePanel({
  workspace,
}: {
  workspace: Pick<
    WorkspaceController,
    | 'backupReady'
    | 'busy'
    | 'candidate'
    | 'crop'
    | 'csvChanged'
    | 'csvReceipt'
    | 'csvStatus'
    | 'currentUser'
    | 'data'
    | 'filesReading'
    | 'gallery'
    | 'galleryPage'
    | 'heldIds'
    | 'heldImages'
    | 'hiddenImages'
    | 'hideImage'
    | 'imageFilter'
    | 'imageView'
    | 'imageWarnings'
    | 'importDialog'
    | 'mode'
    | 'openRecords'
    | 'pdfChanged'
    | 'pdfReceipt'
    | 'pdfStatus'
    | 'prepareCsvExport'
    | 'recovery'
    | 'resetAllWorkspace'
    | 'resetExtractedImages'
    | 'restoreSnapshot'
    | 'saved'
    | 'selectedImageId'
    | 'setBackup'
    | 'setBackupError'
    | 'setCrop'
    | 'setHiddenImages'
    | 'setImageFilter'
    | 'setImagePage'
    | 'setImagePreview'
    | 'setImageView'
    | 'setImportExamStage'
    | 'setNotice'
    | 'setRecovery'
    | 'setSelectedImageId'
    | 'sourceCollapsed'
    | 'toggleHeldImage'
    | 'usedImages'
    | 'visibleGallery'
  >;
}) {
  const { backupReady, data, imageWarnings, recovery, sourceCollapsed } =
    workspace;

  return (
    <aside
      className="paired-import-source"
      id="workspace-source"
      hidden={sourceCollapsed}
      aria-label="取り込みと画像一覧"
    >
      {!backupReady ? (
        <section
          className="quiz-card workspace-recovery workspace-recovery-loading"
          role="status"
          aria-live="polite"
        >
          <p className="workspace-recovery-loading-text">
            <span className="workspace-loading-spinner" aria-hidden="true" />
            作業履歴をロード中…
          </p>
        </section>
      ) : recovery ? (
        <WorkspaceRecoveryPanel workspace={workspace} />
      ) : null}
      <WorkspaceImportPanel workspace={workspace} />
      <WorkspaceImageGallery workspace={workspace} />
      {(imageWarnings.length > 0 ||
        (data?.skipped.length ?? 0) + (data?.warnings.length ?? 0) > 0) && (
        <details className="quiz-card">
          <summary>取り込みの確認事項</summary>
          {[
            ...imageWarnings,
            ...(data?.skipped ?? []),
            ...(data?.warnings ?? []),
          ].map((warning, i) => (
            <p key={i}>{warning}</p>
          ))}
        </details>
      )}
      <div className="report-cheer">
        <LocalImage
          filename="mascot.png"
          alt="マスコット"
          className="report-mascot"
        />
        <p>いつも準備してくれてありがとう！原本と見比べて確認しよう。</p>
      </div>
    </aside>
  );
}
