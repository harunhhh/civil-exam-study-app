import * as draftActions from './actions/draftActions.ts';
import * as editorActions from './actions/editorActions.ts';
import * as firstExamActions from './actions/firstExamActions.ts';
import * as historyActions from './actions/historyActions.ts';
import * as imagesActions from './actions/imagesActions.ts';
import * as importsActions from './actions/importsActions.ts';
import * as recordsActions from './actions/recordsActions.ts';
import * as reportsActions from './actions/reportsActions.ts';
import * as saveActions from './actions/saveActions.ts';
import * as tabsActions from './actions/tabsActions.ts';
import type { WorkspaceController } from './workspaceTypes';
function bindAction<Args extends unknown[], Result>(
  getWorkspace: () => WorkspaceController,
  action: (workspace: WorkspaceController, ...args: Args) => Result,
) {
  return (...args: Args) => action(getWorkspace(), ...args);
}
export function createWorkspaceActions(
  getWorkspace: () => WorkspaceController,
) {
  return {
    removePurgedRecord: bindAction(
      getWorkspace,
      recordsActions.removePurgedRecord,
    ),
    toggleRecord: bindAction(getWorkspace, recordsActions.toggleRecord),
    checkpoint: bindAction(getWorkspace, draftActions.checkpoint),
    resetAllWorkspace: bindAction(getWorkspace, draftActions.resetAllWorkspace),
    restoreSnapshot: bindAction(getWorkspace, draftActions.restoreSnapshot),
    resetExtractedImages: bindAction(
      getWorkspace,
      imagesActions.resetExtractedImages,
    ),
    fileReadingChanged: bindAction(
      getWorkspace,
      draftActions.fileReadingChanged,
    ),
    leave: bindAction(getWorkspace, draftActions.leave),
    run: bindAction(getWorkspace, draftActions.run),
    update: bindAction(getWorkspace, draftActions.update),
    updateQuestion: bindAction(getWorkspace, draftActions.updateQuestion),
    updateBlank: bindAction(getWorkspace, draftActions.updateBlank),
    select: bindAction(getWorkspace, tabsActions.select),
    tabKey: bindAction(getWorkspace, tabsActions.tabKey),
    addQuestion: bindAction(getWorkspace, tabsActions.addQuestion),
    rememberClosedTab: bindAction(getWorkspace, tabsActions.rememberClosedTab),
    reopenClosedTab: bindAction(getWorkspace, tabsActions.reopenClosedTab),
    closeQuestionTab: bindAction(getWorkspace, tabsActions.closeQuestionTab),
    removeQuestion: bindAction(getWorkspace, tabsActions.removeQuestion),
    changeQuestionDeleted: bindAction(
      getWorkspace,
      recordsActions.changeQuestionDeleted,
    ),
    toggleHeldImage: bindAction(getWorkspace, imagesActions.toggleHeldImage),
    openRecords: bindAction(getWorkspace, recordsActions.openRecords),
    reloadFirstExamRecords: bindAction(
      getWorkspace,
      recordsActions.reloadFirstExamRecords,
    ),
    toggleAltChoice: bindAction(getWorkspace, firstExamActions.toggleAltChoice),
    handleSaveFirstExam: bindAction(
      getWorkspace,
      firstExamActions.handleSaveFirstExam,
    ),
    handleDeleteFirstExam: bindAction(
      getWorkspace,
      firstExamActions.handleDeleteFirstExam,
    ),
    openNewFirstExam: bindAction(
      getWorkspace,
      firstExamActions.openNewFirstExam,
    ),
    candidateFromFirstExam: bindAction(
      getWorkspace,
      recordsActions.candidateFromFirstExam,
    ),
    openFirstExamRecord: bindAction(
      getWorkspace,
      recordsActions.openFirstExamRecord,
    ),
    openCreateQuestionChoice: bindAction(
      getWorkspace,
      firstExamActions.openCreateQuestionChoice,
    ),
    openRecord: bindAction(getWorkspace, recordsActions.openRecord),
    openFilteredRecords: bindAction(
      getWorkspace,
      recordsActions.openFilteredRecords,
    ),
    openSelectedRecords: bindAction(
      getWorkspace,
      recordsActions.openSelectedRecords,
    ),
    addRecordsToTabs: bindAction(getWorkspace, recordsActions.addRecordsToTabs),
    restoreRecord: bindAction(getWorkspace, recordsActions.restoreRecord),
    markReportResolved: bindAction(
      getWorkspace,
      reportsActions.markReportResolved,
    ),
    openReports: bindAction(getWorkspace, reportsActions.openReports),
    openFirstExamReport: bindAction(
      getWorkspace,
      reportsActions.openFirstExamReport,
    ),
    openHistory: bindAction(getWorkspace, historyActions.openHistory),
    restoreHistorySelection: bindAction(
      getWorkspace,
      historyActions.restoreHistorySelection,
    ),
    loadRevision: bindAction(getWorkspace, historyActions.loadRevision),
    readCsvSample: bindAction(getWorkspace, importsActions.readCsvSample),
    readFileAsText: bindAction(getWorkspace, importsActions.readFileAsText),
    detectFirstExamCsv: bindAction(
      getWorkspace,
      importsActions.detectFirstExamCsv,
    ),
    loadCsv: bindAction(getWorkspace, importsActions.loadCsv),
    prepareCsvExport: bindAction(getWorkspace, importsActions.prepareCsvExport),
    checkGallery: bindAction(getWorkspace, importsActions.checkGallery),
    extract: bindAction(getWorkspace, importsActions.extract),
    addImages: bindAction(getWorkspace, imagesActions.addImages),
    placeImage: bindAction(getWorkspace, imagesActions.placeImage),
    addSubQuestion: bindAction(getWorkspace, editorActions.addSubQuestion),
    addBlank: bindAction(getWorkspace, editorActions.addBlank),
    removePart: bindAction(getWorkspace, editorActions.removePart),
    hideImage: bindAction(getWorkspace, imagesActions.hideImage),
    updateFirstExamCandidate: bindAction(
      getWorkspace,
      editorActions.updateFirstExamCandidate,
    ),
    toggleCandidateAltChoice: bindAction(
      getWorkspace,
      editorActions.toggleCandidateAltChoice,
    ),
    finishSavedTab: bindAction(getWorkspace, saveActions.finishSavedTab),
    register: bindAction(getWorkspace, saveActions.register),
    enterEditor: bindAction(getWorkspace, tabsActions.enterEditor),
    saveCrop: bindAction(getWorkspace, imagesActions.saveCrop),
  };
}
