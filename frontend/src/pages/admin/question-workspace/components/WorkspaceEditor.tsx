import type { WorkspaceController } from '../workspaceTypes';
import WorkspaceEditorHeading from './WorkspaceEditorHeading';
import WorkspaceEmptyEditor from './WorkspaceEmptyEditor';
import WorkspaceFirstExamEditor from './WorkspaceFirstExamEditor';
import WorkspaceSecondExamEditor from './WorkspaceSecondExamEditor';

export default function WorkspaceEditor({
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
    | 'editorHeading'
    | 'focusedTarget'
    | 'format'
    | 'groups'
    | 'imageBlank'
    | 'imageBlanks'
    | 'markReportResolved'
    | 'metadata'
    | 'metadataError'
    | 'numberedGallery'
    | 'openCreateQuestionChoice'
    | 'openReports'
    | 'placeImage'
    | 'question'
    | 'register'
    | 'registered'
    | 'removePart'
    | 'removeQuestion'
    | 'reportsError'
    | 'saved'
    | 'selectedImage'
    | 'selectedIndex'
    | 'setCrop'
    | 'setEditingReportId'
    | 'setExplanationImageLabel'
    | 'setImagePreview'
    | 'setQuestionPreview'
    | 'setSubNumber'
    | 'toggleCandidateAltChoice'
    | 'update'
    | 'updateBlank'
    | 'updateFirstExamCandidate'
    | 'updateQuestion'
  >;
}) {
  const { candidate, question, selectedIndex } = workspace;

  return (
    <div
      id="import-editor-panel"
      role={candidate ? 'tabpanel' : 'region'}
      aria-labelledby={candidate ? `import-tab-${selectedIndex}` : undefined}
      className="paired-import-editor"
      key={candidate?.key}
    >
      {candidate && question ? (
        <>
          <WorkspaceEditorHeading workspace={workspace} />
          {candidate.first_exam ? (
            <WorkspaceFirstExamEditor workspace={workspace} />
          ) : (
            <WorkspaceSecondExamEditor workspace={workspace} />
          )}
        </>
      ) : (
        <WorkspaceEmptyEditor workspace={workspace} />
      )}
    </div>
  );
}
