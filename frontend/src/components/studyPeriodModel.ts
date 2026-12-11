import { formatDateTime, formatExamDate } from '../utils/datetime.ts';
/** 学習期間の表示用の計算（日本時間の日付で見せる） */
const dayFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Tokyo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** ISO の日時を、日本時間の YYYY-MM-DD にする */
export function jstDay(value: string) {
  return dayFormat.format(new Date(value));
}

/**
 * 期間の終わりは「終えた瞬間」で持っているので、日で見せるときは前の日にする。
 * ただし 0 時ちょうどでなければ（学習中を外した日）、その日まで学習していた。
 */
export function periodRange(startedAt: string, endedAt: string | null) {
  const start = jstDay(startedAt);
  if (!endedAt) return { start, end: null as string | null };
  const end = new Date(endedAt);
  const jst = new Date(end.getTime() + 9 * 3600 * 1000);
  const midnight =
    jst.getUTCHours() === 0 &&
    jst.getUTCMinutes() === 0 &&
    jst.getUTCSeconds() === 0 &&
    jst.getUTCMilliseconds() === 0;
  const last = midnight ? new Date(end.getTime() - 1) : end;
  return { start, end: jstDay(last.toISOString()) };
}

export function periodLabel(startedAt: string, endedAt: string | null) {
  const { start, end } = periodRange(startedAt, endedAt);
  // 画面に出す日付は 2026/11/12 の形（計算に使う periodRange は YYYY-MM-DD のまま）
  return `${formatExamDate(start)} 〜 ${end ? formatExamDate(end) : '学習中'}`;
}

const fieldLabels: Record<string, string> = {
  start: '学習中にした',
  end: '学習中を外した',
  started_at: '開始日を直した',
  ended_at: '終了日を直した',
  exam: '試験を変えた',
};
export const changeLabel = (field: string) => fieldLabels[field] ?? field;

/**
 * 変更の記録の値を画面に出す形にする。日時は「2026/11/12 14:36」、日付は「2026/11/12」。
 * サーバーは値を文字列で記録する（「2026-11-12 05:36:27+00:00」や「T」区切り）。それ以外はそのまま出す
 */
export function changeValueLabel(value: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return formatExamDate(value);
  const match =
    /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(Z|[+-]\d{2}:?\d{2})?$/.exec(
      value,
    );
  if (!match) return value;
  const time = Date.parse(`${match[1]}T${match[2]}${match[3] ?? 'Z'}`);
  return Number.isFinite(time) ? formatDateTime(time) : value;
}
