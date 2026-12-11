import {
  createFirstExamQuestion,
  updateFirstExamQuestion,
  type FirstExamQuestion,
  type FirstExamQuestionInput,
} from '../../../../api/firstExam';
import { messageOf } from '../workspaceModel';
import type { WorkspaceController } from '../workspaceTypes';

export function toggleAltChoice(
  workspace: WorkspaceController,
  choiceNum: number,
) {
  const { firstExamEditing, setFirstExamEditing } = workspace;

  if (!firstExamEditing) return;
  const currentAlts = (firstExamEditing.alt_choices || '')
    .split(',')
    .map((s) => s.trim())
    .filter(
      (s) =>
        s &&
        s !== String(choiceNum) &&
        s !== String(firstExamEditing.correct_choice),
    );
  const alreadySelected = (firstExamEditing.alt_choices || '')
    .split(',')
    .map((s) => s.trim())
    .includes(String(choiceNum));
  let nextAlts: string[];
  if (alreadySelected) {
    nextAlts = currentAlts;
  } else {
    nextAlts = [...currentAlts, String(choiceNum)].sort();
  }
  setFirstExamEditing({
    ...firstExamEditing,
    alt_choices: nextAlts.length ? nextAlts.join(',') : null,
  });
}

export async function handleSaveFirstExam(workspace: WorkspaceController) {
  const {
    firstExamDialog,
    firstExamEditing,
    reloadFirstExamRecords,
    setFirstExamEditing,
    setFirstExamFormError,
    setFirstExamSaving,
    setNotice,
  } = workspace;

  if (!firstExamEditing) return;
  setFirstExamFormError('');
  const hasImages =
    Boolean(firstExamEditing.image_file?.trim()) ||
    (firstExamEditing.image_files?.length ?? 0) > 0 ||
    Object.values(firstExamEditing.choice_images ?? {}).some(
      (list) => (list?.length ?? 0) > 0,
    );
  if (!firstExamEditing.text.trim() && !hasImages) {
    setFirstExamFormError('問題文を入力するか、画像を追加してください。');
    return;
  }
  const hasChoiceImages =
    firstExamEditing.choice_images &&
    Object.values(firstExamEditing.choice_images).some(
      (list) => (list?.length ?? 0) > 0,
    );
  const hasChoiceTexts =
    Boolean(firstExamEditing.choice_1.trim()) &&
    Boolean(firstExamEditing.choice_2.trim()) &&
    Boolean(firstExamEditing.choice_3.trim()) &&
    Boolean(firstExamEditing.choice_4.trim());
  if (!hasChoiceTexts && !hasChoiceImages && !hasImages) {
    setFirstExamFormError(
      '選択肢1〜4を入力するか、選択肢画像を追加してください。',
    );
    return;
  }
  setFirstExamSaving(true);
  try {
    const payload: FirstExamQuestionInput = {
      grade: firstExamEditing.grade,
      year: Number(firstExamEditing.year),
      period: firstExamEditing.period || null,
      number: Number(firstExamEditing.number),
      exam_section: firstExamEditing.exam_section || null,
      field_id: firstExamEditing.field_id,
      subfield_id: firstExamEditing.subfield_id,
      text: firstExamEditing.text.trim(),
      choice_1: firstExamEditing.choice_1.trim(),
      choice_2: firstExamEditing.choice_2.trim(),
      choice_3: firstExamEditing.choice_3.trim(),
      choice_4: firstExamEditing.choice_4.trim(),
      correct_choice: firstExamEditing.correct_choice,
      alt_choices: firstExamEditing.alt_choices?.trim() || null,
      explanation: firstExamEditing.explanation?.trim() || null,
      image_file: firstExamEditing.image_file?.trim() || null,
    };
    if (firstExamEditing.id === 0) {
      await createFirstExamQuestion(payload);
      setNotice('1次試験（4択）の問題を作成しました。');
    } else {
      await updateFirstExamQuestion(
        firstExamEditing.id,
        payload,
        firstExamEditing.updated_at,
      );
      setNotice('1次試験（4択）の問題を更新しました。');
    }
    await reloadFirstExamRecords();
    firstExamDialog.current?.close();
    setFirstExamEditing(null);
  } catch (err) {
    setFirstExamFormError(messageOf(err));
  } finally {
    setFirstExamSaving(false);
  }
}

export async function handleDeleteFirstExam(
  workspace: WorkspaceController,
  id: number,
) {
  const {
    candidateFromFirstExam,
    changeQuestionDeleted,
    firstExamDialog,
    firstExamEditing,
    firstExamRecords,
    setFirstExamEditing,
    setFirstExamPreview,
  } = workspace;

  const item =
    firstExamRecords.find((record) => record.id === id) ?? firstExamEditing;
  if (
    !item ||
    !(await changeQuestionDeleted(candidateFromFirstExam(item), false))
  )
    return;
  setFirstExamPreview(null);
  firstExamDialog.current?.close();
  setFirstExamEditing(null);
}

export function openNewFirstExam(workspace: WorkspaceController) {
  const {
    candidateFromFirstExam,
    data,
    metadata,
    setCurrent,
    setData,
    setExplanationImageLabel,
    setNotice,
    setSubNumber,
  } = workspace;

  const currentCandidates = data?.candidates ?? [];
  const prevFirst = [...currentCandidates]
    .reverse()
    .find((c) => c.first_exam)?.first_exam;
  const nextNum = prevFirst ? prevFirst.number + 1 : 1;
  const fe: FirstExamQuestion = {
    id: 0,
    grade: prevFirst?.grade ?? 2,
    year: prevFirst?.year ?? new Date().getFullYear(),
    period: prevFirst?.period ?? '前期',
    number: nextNum,
    exam_section: prevFirst?.exam_section ?? null,
    field_id: prevFirst?.field_id ?? null,
    subfield_id: null,
    text: '',
    choice_1: '',
    choice_2: '',
    choice_3: '',
    choice_4: '',
    correct_choice: 1,
    alt_choices: null,
    explanation: '',
    image_file: null,
  };
  const nextRow = candidateFromFirstExam(fe, 'manual');
  const nextCandidates = [...currentCandidates, nextRow];
  setData(
    data
      ? { ...data, candidates: nextCandidates, total: nextCandidates.length }
      : {
          ...metadata,
          candidates: nextCandidates,
          total: nextCandidates.length,
          skipped: [],
          warnings: [],
        },
  );
  setCurrent(nextCandidates.length - 1);
  setSubNumber(null);
  setExplanationImageLabel('');
  setNotice(`1次試験・問題${fe.number}の新規作成タブを追加しました。`);
}

export function openCreateQuestionChoice(workspace: WorkspaceController) {
  const { createQuestionChoiceDialog } = workspace;

  createQuestionChoiceDialog.current?.showModal();
}
