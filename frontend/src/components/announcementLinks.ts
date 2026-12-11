import type { Announcement } from '../api/announcements';

// 1次と2次は別テーブルのID。同じ数値でも同じ問題として扱わない。
export function linkedQuestionCount(item: Announcement): number {
  return item.question_ids.length + (item.first_exam_question_ids?.length ?? 0);
}

export function linkedQuestionLabel(item: Announcement): string {
  const count = linkedQuestionCount(item);
  const selections = item.question_selections ?? [];
  const subCount = selections.reduce(
    (total, selection) => total + selection.sub_question_ids.length,
    0,
  );
  return `${count}大問${subCount ? `（うち${selections.length}大問は${subCount}小問を指定）` : ''}`;
}

export function isTextOnlyAnnouncement(item: Announcement): boolean {
  return (
    linkedQuestionCount(item) === 0 &&
    !item.mock_exam_id &&
    !item.mock_exam_ids?.length &&
    !item.mock_exams?.length
  );
}
