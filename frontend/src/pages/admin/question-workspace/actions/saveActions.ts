import {
  registerCandidate,
  type Candidate,
} from '../../../../api/importWorkspace';
import { prepareFirstExamImages } from '../../firstExamImages';
import {
  acceptSavedCandidate,
  closeWorkspaceTab,
  formatOf,
  prepareCandidate,
} from '../../importWorkspaceDraft';
import { rememberSavedImageUsage } from '../../workspaceImageUsage';

import {
  createFirstExamQuestion,
  updateFirstExamQuestion,
  uploadFirstExamImage,
  type FirstExamQuestionInput,
} from '../../../../api/firstExam';
import { formatEraYear } from '../../../../utils/era';
import { messageOf, SAVE_MESSAGE } from '../workspaceModel';
import type { WorkspaceController } from '../workspaceTypes';

export function finishSavedTab(workspace: WorkspaceController, row: Candidate) {
  const {
    data,
    rememberClosedTab,
    selectedIndex,
    setCurrent,
    setData,
    setEditingReportId,
    setExplanationImageLabel,
    setFormats,
    setGallery,
    setSaved,
    setSubNumber,
  } = workspace;

  if (!data) return;
  rememberClosedTab(row, true);
  const result = closeWorkspaceTab(data.candidates, row.key, selectedIndex);
  setGallery((images) => rememberSavedImageUsage(images, row));
  setData((prev) =>
    prev
      ? {
          ...prev,
          candidates: prev.candidates.filter((item) => item.key !== row.key),
          total: prev.candidates.filter((item) => item.key !== row.key).length,
        }
      : prev,
  );
  setCurrent(result.current);
  setSaved((rows) => rows.filter((key) => key !== row.key));
  setFormats((previous) =>
    Object.fromEntries(
      Object.entries(previous).filter(([key]) => key !== row.key),
    ),
  );
  setSubNumber(null);
  setExplanationImageLabel('');
  setEditingReportId(null);
  requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'instant' }));
}

export async function register(workspace: WorkspaceController) {
  const {
    candidate,
    candidateFromFirstExam,
    data,
    finishSavedTab,
    firstExamRecords,
    gallery,
    question,
    registered,
    reloadFirstExamRecords,
    run,
    setError,
    setNotice,
  } = workspace;

  if (candidate?.first_exam && !candidate.deleted && !registered) {
    const fe = candidate.first_exam;
    const hasProblemImages =
      (candidate.base_images?.problem ?? []).length > 0 ||
      candidate.attachments.some((att) => att.target_label === null) ||
      Boolean(fe.image_file?.trim()) ||
      (fe.image_files?.length ?? 0) > 0;
    const hasChoiceImages =
      Object.values(candidate.base_images?.answers ?? {}).some(
        (list) => list.length > 0,
      ) ||
      candidate.attachments.some((att) =>
        /^choice:[1-4]$/.test(att.target_label ?? ''),
      ) ||
      Object.values(fe.choice_images ?? {}).some(
        (list) => (list?.length ?? 0) > 0,
      );
    const hasAnyImages = hasProblemImages || hasChoiceImages;
    if (!fe.text.trim() && !hasAnyImages) {
      setError('問題文を入力するか、画像を追加してください。');
      return;
    }
    const hasChoiceTexts =
      Boolean(fe.choice_1.trim()) &&
      Boolean(fe.choice_2.trim()) &&
      Boolean(fe.choice_3.trim()) &&
      Boolean(fe.choice_4.trim());
    if (!hasChoiceTexts && !hasChoiceImages && !hasAnyImages) {
      setError('選択肢1〜4を入力するか、画像を追加してください。');
      return;
    }
    const existingId =
      fe.id > 0
        ? fe.id
        : (firstExamRecords.find(
            (r) =>
              r.grade === fe.grade &&
              r.year === fe.year &&
              (r.period || null) === (fe.period || null) &&
              r.number === fe.number,
          )?.id ?? 0);
    if (
      !window.confirm(
        existingId > 0
          ? `1次試験・${fe.grade}級・${formatEraYear(fe.year)}${fe.period ? `・${fe.period}` : ''}・問題${fe.number}を更新しますか？`
          : 'この1次試験（4択）問題をDBに登録しますか？',
      )
    )
      return;
    await run(SAVE_MESSAGE, async () => {
      const { paths, savedAttachments, choiceImages, explanationImages } =
        await prepareFirstExamImages(candidate, gallery, uploadFirstExamImage);
      const payload: FirstExamQuestionInput = {
        grade: fe.grade,
        year: Number(fe.year),
        period: fe.period || null,
        number: Number(fe.number),
        exam_section: fe.exam_section || null,
        field_id: fe.field_id,
        subfield_id: fe.subfield_id,
        text: fe.text.trim(),
        choice_1: fe.choice_1.trim(),
        choice_2: fe.choice_2.trim(),
        choice_3: fe.choice_3.trim(),
        choice_4: fe.choice_4.trim(),
        correct_choice: fe.correct_choice,
        alt_choices: fe.alt_choices?.trim() || null,
        explanation: fe.explanation?.trim() || null,
        image_file: paths[0] ?? null,
        image_files: paths,
        choice_images: choiceImages,
        explanation_images: explanationImages,
      };
      const savedFe =
        existingId > 0
          ? await updateFirstExamQuestion(
              existingId,
              payload,
              fe.id > 0
                ? fe.updated_at
                : firstExamRecords.find((record) => record.id === existingId)
                    ?.updated_at,
            )
          : await createFirstExamQuestion(payload);
      await reloadFirstExamRecords();
      const built = candidateFromFirstExam(
        savedFe,
        candidate.origin ?? 'record',
      );
      const nextCandidate: Candidate = {
        ...built,
        key: candidate.key,
        saved_in_workspace: true,
        attachments: savedAttachments,
        base_images: {
          problem: (built.base_images?.problem ?? []).filter(
            (image) =>
              !savedAttachments.some(
                (attachment) => attachment.image_path === image.image_path,
              ),
          ),
          answers: Object.fromEntries(
            Object.entries(built.base_images?.answers ?? {}).map(
              ([label, images]) => [
                label,
                images.filter(
                  (image) =>
                    !savedAttachments.some(
                      (attachment) =>
                        attachment.target_label === label &&
                        attachment.image_path === image.image_path,
                    ),
                ),
              ],
            ),
          ),
        },
      };
      finishSavedTab(nextCandidate);
      setNotice(`✓ 1次試験・問題${savedFe.number}を保存してタブを閉じました。`);
    });
    return;
  }
  if (!candidate || candidate.deleted || registered) return;
  let prepared: Candidate;
  try {
    prepared = prepareCandidate(
      {
        ...candidate,
        question: {
          ...candidate.question,
          exam_section: candidate.question.exam_section ?? 'required',
        },
      },
      formatOf(candidate.question),
    );
    if (
      data?.candidates.some(
        (row) =>
          row.key !== candidate.key &&
          !row.first_exam &&
          row.question.grade === question?.grade &&
          row.question.year === question?.year &&
          row.question.number === question?.number,
      )
    )
      throw new Error(
        '同じ級・年度・問題番号のタブがあります。問題番号を確認してください。',
      );
  } catch (error) {
    setError(messageOf(error));
    return;
  }
  if (
    !window.confirm(
      candidate.expected_id
        ? `${question?.grade}級・${question ? formatEraYear(question.year) : ''}・問題${question?.number}を更新しますか？既存画像は保持します。`
        : 'この問題の本文・解答・解説・配置した画像を登録しますか？',
    )
  )
    return;
  await run(SAVE_MESSAGE, async () => {
    const result = await registerCandidate(prepared, gallery);
    const nextCandidate = acceptSavedCandidate(prepared, result);
    finishSavedTab(nextCandidate);
    setNotice(
      `✓ 問題${question?.number}の大問全体を保存してタブを閉じました。`,
    );
  });
}
