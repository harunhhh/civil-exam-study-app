/** URL の数字が 1 以上の整数でなければ null（未指定や 0 で API を呼ばないため） */
export function positiveId(value: string | null) {
  const id = Number(value);
  return value && Number.isSafeInteger(id) && id > 0 ? id : null;
}
