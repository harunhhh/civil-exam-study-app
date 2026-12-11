import FloatingNotice from '../../../components/FloatingNotice';
import LearnerHeader from '../../../components/LearnerHeader';
import ClassificationEditorPage from '../ClassificationEditorPage';
import ImageCropDialog from '../ImageCropDialog';
import { ImportImagePreview, ImportQuestionPreview } from '../ImportImageTools';
import { reportPreviewCandidate } from '../reportDisplay';
import { WorkspaceButton } from './components/WorkspaceControls';

import WorkspaceCreateDialog from './components/WorkspaceCreateDialog';
import WorkspaceEditor from './components/WorkspaceEditor';
import WorkspaceExportDialog from './components/WorkspaceExportDialog';
import WorkspaceFirstExamDialog from './components/WorkspaceFirstExamDialog';
import WorkspaceHistoryDialog from './components/WorkspaceHistoryDialog';
import WorkspaceImportDialog from './components/WorkspaceImportDialog';
import WorkspacePageHeading from './components/WorkspacePageHeading';
import WorkspaceRecordsDialog from './components/WorkspaceRecordsDialog';
import WorkspaceReportsDialog from './components/WorkspaceReportsDialog';
import WorkspaceSaveBar from './components/WorkspaceSaveBar';
import WorkspaceSourcePanel from './components/WorkspaceSourcePanel';
import WorkspaceTabs from './components/WorkspaceTabs';
import WorkspaceToolbar from './components/WorkspaceToolbar';
import { preparePreview } from './workspaceModel';
import type { WorkspaceController } from './workspaceTypes';

export default function QuestionWorkspaceView({
  workspace,
}: {
  workspace: WorkspaceController;
}) {
  const {
    saveCrop,
    busy,
    candidate,
    classificationOpen,
    crop,
    editingReport,
    editorHeading,
    error,
    imageBlank,
    imagePreview,
    leave,
    notice,
    numberedGallery,
    onAdmin,
    onExit,
    onHome,
    onMyPage,
    questionPreview,
    setClassificationOpen,
    setCrop,
    setError,
    setImagePreview,
    setNotice,
    setQuestionPreview,
    setSourceCollapsed,
    sourceCollapsed,
  } = workspace;
  if (classificationOpen)
    return (
      <ClassificationEditorPage
        onBack={() => {
          setClassificationOpen(false);
          requestAnimationFrame(() => editorHeading.current?.focus());
        }}
        onHome={() => leave(onHome)}
        onMyPage={() => leave(onMyPage)}
        onExit={() => leave(onExit)}
        onAdmin={() => leave(onAdmin)}
      />
    );
  return (
    <div className="home-page paired-import-page">
      <a className="skip-link" href="#paired-import-main">
        本文へ移動
      </a>
      <LearnerHeader
        activePage="admin"
        onHome={() => leave(onHome)}
        onMyPage={() => leave(onMyPage)}
        onExit={() => leave(onExit)}
        onAdminNavigate={() => leave(onAdmin)}
      />
      <main
        id="paired-import-main"
        className="home-content paired-import-content"
      >
        <WorkspacePageHeading workspace={workspace} />
        <FloatingNotice
          message={busy || error || notice}
          error={!busy && Boolean(error)}
          persistent={Boolean(busy)}
          onDismiss={() => {
            setError('');
            setNotice('');
          }}
        />
        <WorkspaceToolbar workspace={workspace} />
        <WorkspaceButton
          type="button"
          variant="secondary"
          className="workspace-source-toggle"
          aria-expanded={!sourceCollapsed}
          aria-controls="workspace-source"
          onClick={() => setSourceCollapsed((value) => !value)}
        >
          {sourceCollapsed
            ? '取り込み・画像パネルを表示'
            : '取り込み・画像パネルを折りたたむ'}
        </WorkspaceButton>
        <div
          className={`paired-import-layout${sourceCollapsed ? ' is-source-collapsed' : ''}`}
        >
          <WorkspaceSourcePanel workspace={workspace} />
          <section className="import-editor-shell" aria-label="問題の編集">
            <WorkspaceTabs workspace={workspace} />
            <WorkspaceEditor key={candidate?.key} workspace={workspace} />
            <WorkspaceSaveBar workspace={workspace} />
          </section>
        </div>
      </main>
      <WorkspaceImportDialog workspace={workspace} />
      <WorkspaceRecordsDialog workspace={workspace} />
      <WorkspaceCreateDialog workspace={workspace} />
      <WorkspaceFirstExamDialog workspace={workspace} />
      <WorkspaceHistoryDialog workspace={workspace} />
      <WorkspaceReportsDialog workspace={workspace} />
      {crop && (
        <ImageCropDialog
          image={crop.image}
          onClose={() => setCrop(null)}
          onApply={saveCrop}
        />
      )}
      {imagePreview && (
        <ImportImagePreview
          image={imagePreview}
          onClose={() => setImagePreview(null)}
        />
      )}
      <WorkspaceExportDialog workspace={workspace} />
      {questionPreview && candidate && (
        <ImportQuestionPreview
          workspaceControls
          answersInitiallyOpen
          candidate={preparePreview(
            editingReport
              ? reportPreviewCandidate(candidate, editingReport.content)
              : candidate,
          )}
          initialLabel={imageBlank?.label}
          gallery={numberedGallery}
          onClose={() => setQuestionPreview(false)}
        />
      )}
    </div>
  );
}
