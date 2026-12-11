import {
  type Candidate,
  type ImportBlank,
  type ImportQuestion,
} from '../../../../api/importWorkspace';
import {
  saveWorkspaceBackup,
  type WorkspaceSnapshot,
} from '../../workspaceBackup';

import { messageOf } from '../workspaceModel';
import type { WorkspaceController } from '../workspaceTypes';

export function checkpoint(workspace: WorkspaceController) {
  const {
    answerFile,
    answerPdfs,
    current,
    currentUser,
    data,
    formats,
    gallery,
    heldImages,
    hiddenImages,
    mode,
    problemPdfs,
    questionFile,
    setBackup,
    setBackupError,
    subNumber,
  } = workspace;

  if (currentUser && data)
    void saveWorkspaceBackup(
      currentUser.id,
      {
        data,
        current,
        subNumber,
        formats,
        gallery,
        heldImages,
        hiddenImages,
        questionFile,
        answerFile,
        problemPdfs,
        answerPdfs,
        mode,
      },
      true,
    )
      .then(setBackup)
      .catch(() =>
        setBackupError(
          '履歴の保存に失敗しました。CSVでも内容を保管してください。',
        ),
      );
}

export function resetAllWorkspace(
  workspace: WorkspaceController,
  saveHistory = true,
) {
  const {
    checkpoint,
    currentUser,
    setAnswerFile,
    setAnswerPdfs,
    setClosedTabs,
    setCsvErrorDetails,
    setCsvReceipt,
    setCurrent,
    setData,
    setError,
    setFormats,
    setGallery,
    setHeldImages,
    setHiddenImages,
    setPdfReceipt,
    setProblemPdfs,
    setQuestionFile,
    setSaved,
    setSelectedImageId,
    setSubNumber,
  } = workspace;

  setClosedTabs([]);
  if (saveHistory && currentUser) {
    checkpoint();
  }
  setData(null);
  setCurrent(0);
  setSubNumber(null);
  setFormats({});
  setGallery([]);
  setSelectedImageId(null);
  setHeldImages([]);
  setHiddenImages([]);
  setQuestionFile(null);
  setAnswerFile(null);
  setProblemPdfs([]);
  setAnswerPdfs([]);
  setCsvReceipt(null);
  setPdfReceipt(null);
  setSaved([]);
  setError('');
  setCsvErrorDetails('');
}

export function restoreSnapshot(
  workspace: WorkspaceController,
  value: WorkspaceSnapshot,
) {
  const {
    checkpoint,
    setAnswerFile,
    setAnswerPdfs,
    setClosedTabs,
    setCurrent,
    setData,
    setError,
    setFormats,
    setGallery,
    setHeldImages,
    setHiddenImages,
    setMode,
    setNotice,
    setProblemPdfs,
    setQuestionFile,
    setRecovery,
    setSaved,
    setSubNumber,
  } = workspace;

  setClosedTabs([]);
  checkpoint();
  setData(value.data);
  setCurrent(value.current);
  setSubNumber(value.subNumber);
  setFormats(value.formats);
  setGallery(value.gallery);
  setHeldImages(value.heldImages);
  setHiddenImages(value.hiddenImages);
  setQuestionFile(value.questionFile);
  setAnswerFile(value.answerFile);
  setProblemPdfs(value.problemPdfs);
  setAnswerPdfs(value.answerPdfs);
  setMode(value.mode);
  setSaved([]);
  setRecovery(null);
  setError('');
  setNotice('下書きを復元しました。DBへの保存は別途必要です。');
}

export function fileReadingChanged(
  workspace: WorkspaceController,
  reading: boolean,
) {
  const { setFilesReading } = workspace;

  setFilesReading((count) => Math.max(0, count + (reading ? 1 : -1)));
}

export function leave(workspace: WorkspaceController, callback: () => void) {
  const { checkpoint, pending, working } = workspace;

  if (working.current) return;
  if (
    pending &&
    !window.confirm(
      'DBへ未保存の内容があります。下書き履歴に残して移動しますか？登録済みの問題は保存されています。',
    )
  )
    return;
  checkpoint();
  callback();
}

export async function run(
  workspace: WorkspaceController,
  message: string,
  action: () => Promise<void>,
) {
  const { setBusy, setError, setNotice, working } = workspace;

  if (working.current) return;
  working.current = true;
  setBusy(message);
  setError('');
  setNotice('');
  try {
    await action();
    return true;
  } catch (error) {
    setError(messageOf(error));
    return false;
  } finally {
    working.current = false;
    setBusy('');
  }
}

export function update(
  workspace: WorkspaceController,
  change: Partial<Candidate>,
  duringAction = false,
) {
  const { candidate, setData, setError, setSaved, working } = workspace;

  if (!candidate || candidate.deleted || (working.current && !duringAction))
    return;
  setSaved((rows) => rows.filter((key) => key !== candidate.key));
  setData((prev) =>
    prev
      ? {
          ...prev,
          candidates: prev.candidates.map((row) =>
            row.key === candidate.key ? { ...row, ...change } : row,
          ),
        }
      : prev,
  );
  setError('');
}

export function updateQuestion(
  workspace: WorkspaceController,
  change: Partial<ImportQuestion>,
) {
  const { question, update } = workspace;

  if (question) update({ question: { ...question, ...change } });
}

export function updateBlank(
  workspace: WorkspaceController,
  index: number,
  change: Partial<ImportBlank>,
) {
  const { question, updateQuestion } = workspace;

  if (question)
    updateQuestion({
      blanks: question.blanks.map((blank, i) =>
        i === index ? { ...blank, ...change } : blank,
      ),
    });
}
