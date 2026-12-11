export type ExamGrade = '1' | '2';
export type ExamStage = '1' | '2';
export type SectionKey = 'main' | 'morning' | 'afternoon';
export type ExamItem = {
  question_id: number | null;
  first_exam_question_id?: number | null;
  sub_question_number?: number | null;
  experience_format_id: number | null;
};
export type ExamSection = {
  key: SectionKey;
  time_limit_minutes: number;
  items: (ExamItem | null)[];
};
export const sectionLabel = (key: SectionKey) =>
  ({ main: '試験', morning: '午前の部', afternoon: '午後の部' })[key];
export function defaultSections(
  grade: ExamGrade,
  stage: ExamStage,
): ExamSection[] {
  if (grade === '1' && stage === '1')
    return [
      { key: 'morning', time_limit_minutes: 150, items: [null] },
      { key: 'afternoon', time_limit_minutes: 120, items: [null] },
    ];
  return [
    {
      key: 'main',
      time_limit_minutes: stage === '1' ? 130 : grade === '1' ? 165 : 135,
      items: [null],
    },
  ];
}
export function validateSections(sections: ExamSection[]) {
  if (!sections.length) return '試験の部を選んでください。';
  const selected: ExamItem[] = [];
  for (const section of sections) {
    if (
      !Number.isInteger(section.time_limit_minutes) ||
      section.time_limit_minutes < 1 ||
      section.time_limit_minutes > 480
    )
      return `${sectionLabel(section.key)}の試験時間は1〜480分の整数で入力してください。`;
    if (!section.items.length) return '各部に1問以上追加してください。';
    for (const [index, item] of section.items.entries()) {
      if (!item)
        return `${sectionLabel(section.key)}の問題${index + 1}が未選択です。「問題を選ぶ」から指定してください。`;
      if (selected.some((other) => overlaps(item, other)))
        return '同じ問題・小問は重複して選択できません。';
      selected.push(item);
    }
  }
  return '';
}
export function resizeItems(items: (ExamItem | null)[], size: number) {
  return Array.from({ length: Math.max(1, size) }, (_, i) => items[i] ?? null);
}
export function assignReviewer(
  assignments: Record<number, number | null>,
  examinee: number,
  reviewer: number | null,
) {
  if (examinee === reviewer)
    throw new Error('自分自身を採点者にはできません。');
  return { ...assignments, [examinee]: reviewer };
}

export function overlaps(a: ExamItem, b: ExamItem) {
  if (a.first_exam_question_id != null || b.first_exam_question_id != null)
    return (
      a.first_exam_question_id != null &&
      a.first_exam_question_id === b.first_exam_question_id
    );
  if (a.question_id && b.question_id === a.question_id)
    return (
      a.sub_question_number == null ||
      b.sub_question_number == null ||
      a.sub_question_number === b.sub_question_number
    );
  return (
    a.experience_format_id != null &&
    a.experience_format_id === b.experience_format_id
  );
}
export function availableQuestionScope(
  questionId: number,
  subNumbers: number[],
  isUsed: (item: ExamItem) => boolean,
): number | null {
  return (
    [null, ...subNumbers].find(
      (sub_question_number) =>
        !isUsed({
          question_id: questionId,
          experience_format_id: null,
          sub_question_number,
        }),
    ) ?? null
  );
}
export type ReviewPair = {
  left: number | null;
  right: number | null;
  mutual: boolean;
};
export function pairAssignments(pairs: ReviewPair[]) {
  const rows = new Map<number, number>();
  for (const [index, pair] of pairs.entries()) {
    if (pair.left == null || pair.right == null)
      throw new Error(
        `ペア${index + 1}の左右に利用者を選んでください。不要な枠は削除できます。`,
      );
    if (pair.left === pair.right)
      throw new Error(`ペア${index + 1}に同じ人は選べません。`);
    for (const [from, to] of pair.mutual
      ? [
          [pair.left, pair.right],
          [pair.right, pair.left],
        ]
      : [[pair.left, pair.right]]) {
      if (rows.has(from))
        throw new Error(
          '同じ学習者に複数の採点者が指定されています。ペアを調整してください。',
        );
      rows.set(from, to);
    }
  }
  return [...rows].map(([examinee_user_id, reviewer_user_id]) => ({
    examinee_user_id,
    reviewer_user_id,
  }));
}
