export type ManagedField = { id: number; name: string; order: number };
export const sampleManagedFields: ManagedField[] = [
  { id: 1, name: '土工', order: 0 },
  { id: 2, name: 'コンクリート', order: 1 },
  { id: 3, name: '施工管理', order: 2 },
  { id: 4, name: '法規', order: 3 },
];
export const sortFields = (fields: ManagedField[]) =>
  [...fields].sort((a, b) => a.order - b.order || a.id - b.id);
export function validateFieldName(
  name: string,
  fields: ManagedField[],
  excludeId?: number,
): string | null {
  const clean = name.trim();
  if (!clean) return '分野名を入力してください。';
  if (clean.length > 100) return '分野名は100文字以内にしてください。';
  if (fields.some((field) => field.id !== excludeId && field.name === clean))
    return '同じ名前の分野が既にあります。';
  return null;
}
export function fieldUsage(
  questions: { fieldId: number; deletedAt: string | null }[],
  fieldId: number,
) {
  const rows = questions.filter((question) => question.fieldId === fieldId);
  return {
    active: rows.filter((question) => !question.deletedAt).length,
    deleted: rows.filter((question) => Boolean(question.deletedAt)).length,
  };
}
export function fieldDeleteReason(
  questions: { fieldId: number; deletedAt: string | null }[],
  fieldId: number,
) {
  const count = fieldUsage(questions, fieldId);
  if (count.active)
    return `利用中の問題が${count.active}問残っています。先に別の分野へ移してください。`;
  // 削除済みの問題だけなら削除できる（その問題はサーバー側で未分類になる）
  return null;
}
export function moveField(
  fields: ManagedField[],
  id: number,
  target: number,
): ManagedField[] {
  const ordered = sortFields(fields);
  const index = ordered.findIndex((field) => field.id === id);
  if (
    index < 0 ||
    !Number.isInteger(target) ||
    target < 0 ||
    target >= ordered.length
  )
    return fields;
  const [moved] = ordered.splice(index, 1);
  ordered.splice(target, 0, moved);
  return ordered.map((field, order) => ({ ...field, order }));
}
