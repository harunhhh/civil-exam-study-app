export type ClassificationField = { id: number; name: string };
export type ClassificationSubfield = {
  id: number;
  field_id: number;
  name: string;
};
export type ClassificationValue = { field: string; subfield: string };

export function classificationLabel(
  value: ClassificationValue,
  fields: ClassificationField[],
  subfields: ClassificationSubfield[],
) {
  if (!value.field && !value.subfield) return 'ーーー';
  if (value.field === 'unclassified') return '未分類（大分類なし）';
  const parent = fields.find((field) => String(field.id) === value.field);
  const child = subfields.find(
    (subfield) => String(subfield.id) === value.subfield,
  );
  if (
    value.subfield &&
    !['all', 'unclassified'].includes(value.subfield) &&
    !child
  )
    return '取得できない小分類（選び直してください）';
  if (
    child &&
    value.field &&
    value.field !== 'all' &&
    String(child.field_id) !== value.field
  )
    return '分類の組み合わせを選び直してください';
  if (child) {
    const owner = fields.find((field) => field.id === child.field_id);
    return `${owner?.name ?? '取得できない大分類'} ＞ ${child.name}`;
  }
  if (value.subfield === 'unclassified')
    return `${parent?.name ?? 'すべての大分類'} ＞ 小分類未設定`;
  if (parent) return `${parent.name}すべて`;
  if (value.field && value.field !== 'all')
    return '取得できない分類（選び直してください）';
  return 'すべての分類';
}

export function classificationBranches(
  fields: ClassificationField[],
  subfields: ClassificationSubfield[],
  query: string,
) {
  const term = query.trim().normalize('NFKC').toLocaleLowerCase('ja');
  const matches = (name: string) =>
    name.normalize('NFKC').toLocaleLowerCase('ja').includes(term);
  return fields.flatMap((field) => {
    const children = subfields.filter((child) => child.field_id === field.id);
    const visible =
      !term || matches(field.name)
        ? children
        : children.filter((child) => matches(child.name));
    return !term || matches(field.name) || visible.length
      ? [{ ...field, children: visible }]
      : [];
  });
}

export function classificationPlacement(
  rect: { left: number; top: number; bottom: number; width: number },
  viewportWidth: number,
  viewportHeight: number,
  contentHeight = 480,
  preferredWidth = 720,
  /** 収める範囲。ダイアログの中ではその枠の内側。省略すると画面の端から 12px */
  bounds: { left: number; right: number; top?: number; bottom?: number } = {
    left: 12,
    right: viewportWidth - 12,
  },
) {
  const width = Math.min(
    Math.max(rect.width, preferredWidth),
    bounds.right - bounds.left,
  );
  const left = Math.max(bounds.left, Math.min(rect.left, bounds.right - width));
  const upper = bounds.top ?? 12;
  const lower = bounds.bottom ?? viewportHeight - 12;
  const maxHeight = Math.min(contentHeight, lower - upper);
  const below = lower - rect.bottom;
  const above = rect.top - upper;
  const top =
    contentHeight <= below
      ? rect.bottom + 4
      : contentHeight <= above
        ? rect.top - contentHeight - 4
        : Math.max(upper, Math.min(rect.bottom + 4, lower - maxHeight));
  return { left, width, top, bottom: 'auto' as const, maxHeight };
}
