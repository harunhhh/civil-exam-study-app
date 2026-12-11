// 画面に出す日時の書き方を、全画面でそろえる（2026-11-12 Bさんの決定）。
// 日時は「2026/11/12 09:07」、日付は「2026/11/25」。時刻はいつも日本時間で出す
// （PC の時刻の設定によらない）。日付の計算（YYYY-MM-DD を作る）には使わない。

const TIME_ZONE = 'Asia/Tokyo';

export const dateTimeFormat = new Intl.DateTimeFormat('ja-JP', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const dateFormat = new Intl.DateTimeFormat('ja-JP', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const timeFormat = new Intl.DateTimeFormat('ja-JP', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

type DateValue = string | number | Date;

/** 例：2026/11/12 09:07 */
export const formatDateTime = (value: DateValue) =>
  dateTimeFormat.format(new Date(value));

/** 例：2026/11/12（日時から日付だけを出す） */
export const formatDate = (value: DateValue) =>
  dateFormat.format(new Date(value));

/** 例：09:07:05（下書きの自動保存の時刻など、秒まで出すもの） */
export const formatTime = (value: DateValue) =>
  timeFormat.format(new Date(value));

/**
 * 試験日など、API が「YYYY-MM-DD」で返す日付を「2026/11/25」にする。
 * 時刻を持たない日付なので、Date にせず文字列のまま変える（時差で日がずれないように）。
 */
export const formatExamDate = (value: string) => value.replaceAll('-', '/');
