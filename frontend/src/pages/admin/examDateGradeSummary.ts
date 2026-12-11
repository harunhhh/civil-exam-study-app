// 試験日ごとの成績（F23）を、表示しているユーザだけで足し合わせる
export type ExamDateRecord = {
  exam_date_id: number;
  user_id: number;
  answered: number;
  correct: number;
  pending: number;
};

export function sumExamDate(
  examDateId: number,
  records: ExamDateRecord[],
  userIds: Set<number>,
) {
  let answered = 0;
  let correct = 0;
  let pending = 0;
  for (const row of records) {
    if (row.exam_date_id !== examDateId || !userIds.has(row.user_id)) continue;
    answered += row.answered;
    correct += row.correct;
    pending += row.pending;
  }
  // 採点待ちは正答にも不正答にも数えない。正答率も判定済みの数で割る
  const judged = answered - pending;
  return {
    answered,
    correct,
    incorrect: judged - correct,
    pending,
    rate: judged ? Math.round((correct / judged) * 100) : null,
  };
}

const slash = (date: string) => date.replaceAll('-', '/');

export function describePeriod(start: string | null, end: string) {
  return `${start ? slash(start) : '最初'} 〜 ${slash(end)}`;
}

export { examGradeLabel } from '../../utils/examGrade.ts';
