import {
  overlaps,
  type ExamItem,
  type ExamSection,
} from './mockExamBuilder.ts';

/** ランダムに選ぶ候補（検索結果の問題のうち、使う項目だけ） */
export type RandomCandidate = {
  question_id: number;
  year: number;
  field_id?: number | null;
  deleted_at?: string | null;
};

/** 年度の範囲と分野で候補をしぼる。分野が空ならすべての分野。 */
export function filterCandidates<T extends RandomCandidate>(
  rows: T[],
  {
    fromYear,
    toYear,
    fieldIds,
  }: { fromYear: number | null; toYear: number | null; fieldIds: number[] },
) {
  const low = Math.min(fromYear ?? -Infinity, toYear ?? Infinity);
  const high = Math.max(fromYear ?? -Infinity, toYear ?? Infinity);
  const seen = new Set<number>();
  return rows.filter((row) => {
    if (row.deleted_at || seen.has(row.question_id)) return false;
    seen.add(row.question_id);
    if (row.year < low || row.year > high) return false;
    return (
      !fieldIds.length ||
      (row.field_id != null && fieldIds.includes(row.field_id))
    );
  });
}

function shuffle<T>(values: T[], random: () => number) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * 選んだ部の問題番号を、候補からランダムに埋める。
 * mode が empty なら空いている番号だけ、all なら経験記述以外をすべて入れ替える。
 * ほかの番号・ほかの部で使っている問題は選ばない。
 */
export function randomFill({
  sections,
  sectionKey,
  stage,
  candidates,
  mode,
  random = Math.random,
}: {
  sections: ExamSection[];
  sectionKey: ExamSection['key'];
  stage: '1' | '2';
  candidates: RandomCandidate[];
  mode: 'empty' | 'all';
  random?: () => number;
}) {
  const target = sections.find((s) => s.key === sectionKey);
  if (!target) return { sections, filled: 0, shortage: 0 };
  const replace = (item: ExamItem | null) =>
    item === null || (mode === 'all' && item.experience_format_id == null);
  const kept: ExamItem[] = sections.flatMap((s) =>
    s.items.filter(
      (item, index): item is ExamItem =>
        item !== null && !(s.key === sectionKey && replace(s.items[index])),
    ),
  );
  const toItem = (row: RandomCandidate): ExamItem =>
    stage === '1'
      ? {
          question_id: null,
          first_exam_question_id: row.question_id,
          experience_format_id: null,
          sub_question_number: null,
        }
      : {
          question_id: row.question_id,
          experience_format_id: null,
          sub_question_number: null,
        };
  const pool = shuffle(
    candidates
      .map(toItem)
      .filter((item) => !kept.some((used) => overlaps(item, used))),
    random,
  );
  let filled = 0;
  let shortage = 0;
  const items = target.items.map((item) => {
    if (!replace(item)) return item;
    const next = pool.shift();
    if (!next) {
      shortage++;
      return mode === 'all' ? null : item;
    }
    filled++;
    return next;
  });
  return {
    sections: sections.map((s) => (s.key === sectionKey ? { ...s, items } : s)),
    filled,
    shortage,
  };
}
