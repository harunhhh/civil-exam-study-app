import {
  type ImportBlank,
  type ImportQuestion,
} from '../../../../api/importWorkspace';
import {
  nextBlank,
  removeDraftParts,
  setSubFormat,
} from '../../importWorkspaceDraft';

import { type FirstExamQuestion } from '../../../../api/firstExam';
import { messageOf } from '../workspaceModel';
import type { WorkspaceController } from '../workspaceTypes';

export function addSubQuestion(workspace: WorkspaceController) {
  const {
    candidate,
    format,
    groups,
    question,
    setExplanationImageLabel,
    setSubNumber,
    update,
  } = workspace;

  if (!question || (question.sub_questions?.length ?? 0) >= 50) return;
  let number = 1;
  while (groups.includes(number)) number++;
  if (number > 50) return;
  const blank = nextBlank(
    [
      ...question.blanks,
      ...(candidate?.protected_labels ?? []).map(
        (label) => ({ label }) as ImportBlank,
      ),
    ],
    number,
  );
  if (format === 'choice') blank.choices = ['', ''];
  if (candidate)
    update(
      setSubFormat(
        {
          ...candidate,
          question: {
            ...question,
            sub_questions: [
              ...(question.sub_questions ?? []),
              {
                number,
                text:
                  format === 'short_answer' || format === 'experience'
                    ? ''
                    : `{{${blank.label}}}`,
              },
            ],
            blanks: [...question.blanks, blank],
          },
        },
        number,
        format,
      ),
    );
  setSubNumber(number);
  setExplanationImageLabel(blank.label);
}

export function addBlank(workspace: WorkspaceController) {
  const {
    activeSub,
    candidate,
    format,
    question,
    setExplanationImageLabel,
    updateQuestion,
  } = workspace;

  if (!question || question.blanks.length >= 100) return;
  const blank = nextBlank(
    [
      ...question.blanks,
      ...(candidate?.protected_labels ?? []).map(
        (label) => ({ label }) as ImportBlank,
      ),
    ],
    activeSub,
  );
  if (format === 'choice') blank.choices = ['', ''];
  const change: Partial<ImportQuestion> = {
    blanks: [...question.blanks, blank],
  };
  if (format !== 'short_answer' && format !== 'experience') {
    if (activeSub === null)
      change.text = `${question.text}\n{{${blank.label}}}`;
    else
      change.sub_questions = question.sub_questions?.map((sub) =>
        sub.number === activeSub
          ? { ...sub, text: `${sub.text}\n{{${blank.label}}}` }
          : sub,
      );
  }
  updateQuestion(change);
  setExplanationImageLabel(blank.label);
}

export function removePart(workspace: WorkspaceController, label?: string) {
  const { activeSub, candidate, question, setError, update, working } =
    workspace;

  if (!candidate || !question || working.current) return;
  const labels = label
    ? [label]
    : question.blanks
        .filter((blank) => (blank.sub_question_number ?? null) === activeSub)
        .map((blank) => blank.label);
  if (
    !window.confirm(
      label
        ? `解答（${label}）と対応する解説・画像配置を削除しますか？保存履歴・学習履歴は残ります。`
        : `小問${activeSub}と対応する解答・解説・画像配置を削除しますか？保存済みの内容と学習履歴は残ります。`,
    )
  )
    return;
  try {
    update(
      removeDraftParts(
        candidate,
        labels,
        label || activeSub === null ? undefined : activeSub,
      ),
    );
  } catch (error) {
    setError(messageOf(error));
  }
}

export function updateFirstExamCandidate(
  workspace: WorkspaceController,
  patch: Partial<FirstExamQuestion>,
) {
  const { candidate, candidateFromFirstExam, update } = workspace;

  if (!candidate?.first_exam) return;
  const nextFe: FirstExamQuestion = { ...candidate.first_exam, ...patch };
  if ('image_file' in patch && !('image_files' in patch)) {
    const current = [
      ...(candidate.base_images?.problem ?? []).map(
        (image) => image.image_path,
      ),
      ...candidate.attachments.flatMap((attachment) =>
        attachment.target_label === null && attachment.image_path
          ? [attachment.image_path]
          : [],
      ),
    ];
    nextFe.image_files = [
      ...new Set([
        ...(patch.image_file ? [patch.image_file] : []),
        ...current.slice(1),
      ]),
    ];
    nextFe.image_file = nextFe.image_files[0] ?? null;
  }
  const rebuilt = candidateFromFirstExam(nextFe, candidate.origin ?? 'record');
  update({
    first_exam: nextFe,
    question: rebuilt.question,
    explanations: rebuilt.explanations,
    image_hints: rebuilt.image_hints,
    ...('image_file' in patch
      ? {
          base_images: rebuilt.base_images,
          attachments: candidate.attachments.filter(
            (attachment) =>
              attachment.target_label !== null || !attachment.image_path,
          ),
        }
      : {}),
  });
}

export function toggleCandidateAltChoice(
  workspace: WorkspaceController,
  choiceNum: number,
) {
  const { candidate, updateFirstExamCandidate } = workspace;

  if (!candidate?.first_exam) return;
  const fe = candidate.first_exam;
  const currentAlts = (fe.alt_choices || '')
    .split(',')
    .map((s) => s.trim())
    .filter(
      (s) => s && s !== String(choiceNum) && s !== String(fe.correct_choice),
    );
  const alreadySelected = (fe.alt_choices || '')
    .split(',')
    .map((s) => s.trim())
    .includes(String(choiceNum));
  const nextAlts = alreadySelected
    ? currentAlts
    : [...currentAlts, String(choiceNum)].sort();
  updateFirstExamCandidate({
    alt_choices: nextAlts.length ? nextAlts.join(',') : null,
  });
}
