import { dateTimeFormat } from './datetime.ts';
export function toJstInput(value: string | null): string {
  if (!value) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(value));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year').padStart(4, '0')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}
export function fromJstInput(value: string): string | null {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))
    throw new Error('正しい日時を入力してください。');
  const date = new Date(`${value}:00+09:00`);
  if (Number.isNaN(date.getTime()) || toJstInput(date.toISOString()) !== value)
    throw new Error('正しい日時を入力してください。');
  return date.toISOString();
}
export const formatNoticeDate = (value: string | null) =>
  value ? dateTimeFormat.format(new Date(value)) : '指定なし';
export function noticePeriod(
  starts: string,
  expires: string,
  newNotice = false,
  now = Date.now(),
) {
  const starts_at = fromJstInput(starts),
    expires_at = fromJstInput(expires);
  if (
    starts_at &&
    expires_at &&
    Date.parse(expires_at) <= Date.parse(starts_at)
  )
    throw new Error('表示終了は表示開始より後にしてください。');
  if (newNotice && expires_at && Date.parse(expires_at) <= now)
    throw new Error('表示終了は現在より後にしてください。');
  return { starts_at, expires_at };
}
