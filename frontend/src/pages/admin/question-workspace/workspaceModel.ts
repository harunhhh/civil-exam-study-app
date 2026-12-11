import {
  type Candidate,
  type ImportQuestion,
} from '../../../api/importWorkspace';
import { formatForBlank } from '../importWorkspaceDraft';

import { type FirstExamQuestion } from '../../../api/firstExam';
export const SAVE_MESSAGE = '問題と画像・解説を保存しています…';
export const MAX_GALLERY_IMAGES = 450;
export const MAX_GALLERY_BYTES = 100 * 1024 * 1024;
export type CsvReceipt = {
  question: File;
  answer: File;
  total: number;
  count: number;
  skipped: number;
};
export type PdfReceipt = { problem: File[]; answer: File[]; count: number };
export const sameFiles = (a: File[], b: File[]) =>
  a.length === b.length && a.every((file, index) => file === b[index]);
export const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : '処理に失敗しました。';
export function firstExamAnswer(item: FirstExamQuestion) {
  const choices = [item.choice_1, item.choice_2, item.choice_3, item.choice_4];
  const alternatives = [
    ...new Set(
      (item.alt_choices ?? '').split(',').map((value) => value.trim()),
    ),
  ].filter(
    (value) => /^[1-4]$/.test(value) && Number(value) !== item.correct_choice,
  );
  const correctChoiceText = choices[item.correct_choice - 1]?.trim();
  const correctAnswer = correctChoiceText
    ? `${item.correct_choice}. ${correctChoiceText}`
    : `${item.correct_choice}`;
  return {
    choices,
    correct_answer: correctAnswer,
    alt_answers: alternatives.map((value) => {
      const altText = choices[Number(value) - 1]?.trim();
      return altText ? `${value}. ${altText}` : `${value}`;
    }),
  };
}
export function preparePreview(candidate: Candidate): Candidate {
  const firstAnswer = candidate.first_exam
    ? firstExamAnswer(candidate.first_exam)
    : null;
  return {
    ...candidate,
    question: {
      ...candidate.question,
      blanks: candidate.question.blanks.map((blank) => ({
        ...blank,
        ...(firstAnswer ?? {}),
        choices:
          firstAnswer?.choices ??
          (formatForBlank(candidate.question, blank) === 'choice'
            ? blank.choices
            : null),
      })),
    },
  };
}
export function subQuestionSummary(question: ImportQuestion) {
  const numbers = [
    ...new Set([
      ...(question.sub_questions ?? []).map((sub) => sub.number),
      ...question.blanks.flatMap((blank) =>
        blank.sub_question_number == null ? [] : [blank.sub_question_number],
      ),
    ]),
  ].sort((a, b) => a - b);
  if (!numbers.length) return '共通の解答';
  return (
    numbers
      .slice(0, 2)
      .map((number) => `小問${number}`)
      .join('・') + (numbers.length > 2 ? ` ほか${numbers.length - 2}件` : '')
  );
}
/**
 * 問題一覧の年度の選択肢。読み込んだ一覧（使用中または削除済み）のうち、
 * 選んでいる試験種別・級・1次の区分に問題がある年度だけを返す（新しい順）。
 * 条件は filterValue を通した値（'' は絞り込まない）。
 */
export function recordYearChoices(
  records: { grade: number; year: number }[],
  firstRecords: { grade: number; year: number; period?: string | null }[],
  examType: string,
  grade: string,
  period: string,
): number[] {
  const gradeMatches = (record: { grade: number }) =>
    !grade || String(record.grade) === grade;
  return [
    ...new Set([
      ...(examType === 'first' || period
        ? []
        : records.filter(gradeMatches).map((record) => record.year)),
      ...(examType === 'second'
        ? []
        : firstRecords
            .filter(
              (record) =>
                gradeMatches(record) &&
                (!period || (record.period ?? '') === period),
            )
            .map((record) => record.year)),
    ]),
  ].sort((a, b) => b - a);
}
