import { formatEraYear } from '../utils/era.ts';

/** ホームの「前回の続き」で見せる、中断した学習の要約 */
export type ResumeSource = {
  start: {
    mode: 'field' | 'year' | 'wrong' | 'random' | 'test';
    field?: string | null;
    year?: number | null;
    examType?: 'first' | 'second' | null;
  };
  questions: unknown[];
  index: number;
  score: { correct: number; answered: number };
  updated_at?: string | null;
};

const dateTime = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo',
  month: 'numeric',
  day: 'numeric',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

export function resumeSummary(source: ResumeSource) {
  const { start } = source;
  const way =
    start.mode === 'field'
      ? `分野別${start.field ? `（${start.field}）` : ''}`
      : start.mode === 'year'
        ? `年度別${start.year ? `（${formatEraYear(start.year)}）` : ''}`
        : start.mode === 'wrong'
          ? '間違えた問題の復習'
          : start.mode === 'test'
            ? '模擬問題'
            : 'ランダム';
  const exam =
    start.examType === 'first'
      ? '1次試験'
      : start.examType === 'second'
        ? '2次試験'
        : '';
  return {
    savedAt: source.updated_at
      ? dateTime.format(new Date(source.updated_at))
      : '',
    way: exam ? `${exam}・${way}` : way,
    progress: `${source.index + 1}問目 / 全${source.questions.length}問`,
    score: `${source.score.answered}問回答・${source.score.correct}問正解`,
  };
}
