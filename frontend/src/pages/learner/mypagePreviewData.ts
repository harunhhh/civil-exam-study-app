// 画面確認用の自作データ。実際の学習履歴・問題は含めない。
import {
  fieldChoiceGroups,
  parseFieldChoice,
} from '../../components/filterOptions.ts';

export const sampleFields = [
  '土工',
  'コンクリート',
  '施工管理',
  '法規',
] as const;
export const sampleYears = [2024, 2023] as const;
export type PreviewRecord = {
  grade: number;
  year: number;
  /** 1次の区分（1級は A・B、2級は 前期・後期）。2次や区分のない年度は空 */
  period?: string | null;
  field: string;
  /** 小分類の名前。決まっていない問題は空 */
  subfield?: string | null;
  date: string;
  answered: number;
  correct: number;
};
export type ProgressFilter = {
  grade: number;
  year?: number;
  period?: string;
  field?: string;
  subfield?: string;
  startDate?: string;
  endDate?: string;
};
export const previewToday = '2026-10-09';
const sampleDates = [
  '2026-09-16',
  '2026-09-20',
  '2026-09-25',
  '2026-09-30',
  '2026-10-03',
  '2026-10-06',
  '2026-10-07',
  '2026-10-08',
  '2026-10-09',
];
export const previewRecords: PreviewRecord[] = [1, 2].flatMap((grade) =>
  sampleYears.flatMap((year, yearIndex) =>
    sampleFields.flatMap((field, fieldIndex) =>
      sampleDates.map((date, dayIndex) => {
        const answered = 3 + ((grade + yearIndex + fieldIndex + dayIndex) % 5);
        const rate = Math.min(
          0.95,
          [0.72, 0.58, 0.65, 0.42][fieldIndex] +
            dayIndex * 0.06 +
            (grade === 2 ? 0.05 : 0),
        );
        return {
          grade,
          year,
          field,
          date,
          answered,
          correct: Math.round(answered * rate),
        };
      }),
    ),
  ),
);

export function aggregatePreview(
  records: PreviewRecord[],
  filter: ProgressFilter,
) {
  const selected = records.filter(
    (record) =>
      (filter.grade === 0 || record.grade === filter.grade) &&
      (filter.year === undefined || record.year === filter.year) &&
      (filter.period === undefined || record.period === filter.period) &&
      (filter.field === undefined || record.field === filter.field) &&
      (filter.subfield === undefined || record.subfield === filter.subfield) &&
      (filter.startDate === undefined || record.date >= filter.startDate) &&
      (filter.endDate === undefined || record.date <= filter.endDate),
  );
  const answered = selected.reduce((sum, record) => sum + record.answered, 0);
  const correct = selected.reduce((sum, record) => sum + record.correct, 0);
  const summarize = (rows: PreviewRecord[]) => {
    const total = rows.reduce((sum, row) => sum + row.answered, 0);
    const right = rows.reduce((sum, row) => sum + row.correct, 0);
    return {
      answered: total,
      correct: right,
      rate: total === 0 ? 0 : Math.round((right / total) * 100),
    };
  };
  return {
    answered,
    correct,
    incorrect: answered - correct,
    rate: answered === 0 ? 0 : Math.round((correct / answered) * 100),
    daily: [...new Set(selected.map((record) => record.date))]
      .sort()
      .map((date) => ({
        date,
        ...summarize(selected.filter((record) => record.date === date)),
      })),
    fields: [...new Set(records.map((record) => record.field))]
      .filter((field) => selected.some((record) => record.field === field))
      .map((field) => ({
        field,
        ...summarize(selected.filter((record) => record.field === field)),
      }))
      .sort((a, b) => a.rate - b.rate),
  };
}

// プレビューの基準日を固定し、端末のタイムゾーンに左右されない日付で集計する。
export function periodDates(days: number, endDate = previewToday) {
  const end = new Date(`${endDate}T00:00:00Z`);
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(end);
    date.setUTCDate(end.getUTCDate() - days + 1 + index);
    return date.toISOString().slice(0, 10);
  });
}

export function cheerMessage(rate: number, answered: number) {
  if (answered === 0) return 'まずは1問から。小さな一歩を応援しているよ！';
  if (rate >= 80)
    return '知識がしっかり身についているね！この調子で積み重ねよう。';
  if (rate >= 60)
    return 'いい調子！間違えた問題を見直して、得意を増やしていこう。';
  return '間違いは学びのチャンス。一つずつ復習していこう！';
}

// 成績の「分野」欄：分野ごとに「〇〇すべて」と、履歴にある小分類を並べる。
// 値は 'all'、「分野名」、「分野名::小分類名」のどれか。
export function fieldFilterGroups(
  fields: readonly string[],
  records: PreviewRecord[],
) {
  const pairs = new Map<string, { field: string; key: string; name: string }>();
  for (const record of records)
    if (record.subfield)
      pairs.set(
        `${record.field}
${record.subfield}`,
        {
          field: record.field,
          key: record.subfield,
          name: record.subfield,
        },
      );
  return fieldChoiceGroups([...fields], [...pairs.values()]);
}
export function fieldFilterValue(
  value: string,
): Pick<ProgressFilter, 'field' | 'subfield'> {
  if (value === 'all') return {};
  const choice = parseFieldChoice(value);
  return choice.subfield
    ? { field: choice.field, subfield: choice.subfield }
    : { field: choice.field };
}
export function fieldFilterLabel(value: string) {
  if (value === 'all') return 'すべての分野';
  const choice = parseFieldChoice(value);
  return choice.subfield
    ? `${choice.field} ＞ ${choice.subfield}`
    : choice.field;
}
