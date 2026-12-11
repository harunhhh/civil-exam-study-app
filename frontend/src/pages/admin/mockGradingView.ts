import type { LearnerMockResults } from '../../api/mockExamResults';
import { dateTimeFormat } from '../../utils/datetime.ts';
export type GradingSource = 'assigned' | 'personal';
export type GradingQuestion = {
  attemptId: string;
  part: string;
  personal: boolean;
  startedAt?: string;
  finishedAt?: string;
  unit: LearnerMockResults['sections'][number]['units'][number];
};
export const gradingSourceName = (source: GradingSource) =>
  source === 'assigned' ? '配信模試' : '個人学習';
export function collectGradingQuestions(
  data: LearnerMockResults | null,
): GradingQuestion[] {
  return (
    data?.sections.flatMap((section) =>
      section.units.map((unit) => ({
        unit,
        attemptId: section.attempt_id,
        part: section.key,
        personal: section.purpose === 'personal',
        startedAt: section.started_at,
        finishedAt: section.finished_at,
      })),
    ) ?? []
  );
}
export const gradingQuestionName = (question: GradingQuestion) =>
  `第${question.unit.unit_index + 1}問`;
export function filterGradingQuestions(
  questions: GradingQuestion[],
  source: GradingSource,
  part = '',
) {
  return questions.filter(
    (question) =>
      question.personal === (source === 'personal') &&
      (!part || question.part === part),
  );
}

export type GradingUnit = GradingQuestion['unit'];
export type GradingDraft = {
  base: GradingQuestion;
  comment: string;
  grades: Record<string, boolean>;
};
export const gradingKey = (question: GradingQuestion) =>
  `${question.attemptId}:${question.unit.unit_index}`;
export const judgmentKey = (grade: GradingUnit['grading_items'][number]) =>
  `${grade.kind}:${grade.answer_log_id ?? grade.experience_answer_id}`;
export function judgmentValue(
  grade: GradingUnit['grading_items'][number],
  draft?: GradingDraft,
) {
  const base = draft?.base.unit.grading_items.find(
    (item) => judgmentKey(item) === judgmentKey(grade),
  );
  return (
    draft?.grades[judgmentKey(grade)] ??
    (base ? base.is_correct : grade.is_correct)
  );
}
export function gradingState(question: GradingQuestion, draft?: GradingDraft) {
  if (
    question.unit.grading_items.some(
      (grade) => judgmentValue(grade, draft) == null,
    )
  )
    return '未採点';
  if (draft) return '入力済み・未送信';
  return question.unit.feedback ? '送信済み' : '送信待ち';
}
export function answerHeading(label: string) {
  const value = label.trim();
  return !value
    ? '解答'
    : /^(解答|回答|経験記述|[（(]|[①-⑳])/.test(value)
      ? value
      : `解答 ${value}`;
}
export const referenceText = (text: string) =>
  text.replace(/(^|\n)解答\s*解答(?=\s*[：:])/g, '$1解答');
export function answerGrade(unit: GradingUnit, answerIndex: number) {
  const answer = unit.answers[answerIndex];
  if (!answer) return undefined;
  if (answer.answer_log_id != null)
    return unit.grading_items.find(
      (grade) =>
        grade.kind === 'short_answer' &&
        grade.answer_log_id === answer.answer_log_id,
    );
  // 旧APIでは同名解答を推測して結び付けない。判定欄は別途すべて表示する。
  if (unit.answers.filter((row) => row.label === answer.label).length !== 1)
    return undefined;
  const candidates = unit.grading_items.filter(
    (grade) => grade.kind === 'short_answer' && grade.label === answer.label,
  );
  return candidates.length === 1 ? candidates[0] : undefined;
}
export function sourceStatus(
  data: LearnerMockResults | null,
  source: GradingSource,
) {
  const entries = data?.attempt_statuses?.filter(
    (row) => row.purpose === source,
  );
  if (!entries?.length)
    return filterGradingQuestions(collectGradingQuestions(data), source).length
      ? '提出済み'
      : '提出なし';
  if (entries.every((row) => row.status === 'completed')) return '提出済み';
  if (entries.some((row) => row.status === 'completed')) return '一部提出済み';
  return entries.some((row) => row.status === 'in_progress')
    ? '受験中・未提出'
    : '未受験';
}
export function feedbackBatch(
  questions: GradingQuestion[],
  drafts: Record<string, GradingDraft>,
  examId: number,
) {
  const pending: number[] = [];
  const items = questions.map((question, index) => {
    const entry = drafts[gradingKey(question)];
    const base = entry?.base ?? question;
    const grades = base.unit.grading_items.flatMap((grade) => {
      const correct = judgmentValue(grade, entry);
      if (correct == null) {
        if (!pending.includes(index)) pending.push(index);
        return [];
      }
      return [
        {
          answer_log_id: grade.answer_log_id,
          experience_answer_id: grade.experience_answer_id,
          mock_exam_id: examId,
          is_correct: correct,
          check_version: true as const,
          expected_reviewed_at: grade.reviewed_at,
        },
      ];
    });
    return {
      attempt_id: base.attemptId,
      unit_index: base.unit.unit_index,
      comment: entry?.comment ?? base.unit.feedback?.comment ?? '',
      expected_reviewed_at: base.unit.feedback?.reviewed_at ?? null,
      grades,
    };
  });
  return { items, pending };
}

export function formatGradingDate(value?: string) {
  if (!value) return '—';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return dateTimeFormat.format(date);
}
export function gradingAttempts(questions: GradingQuestion[]) {
  return [
    ...new Map(
      questions.map((question) => [question.attemptId, question]),
    ).values(),
  ];
}
