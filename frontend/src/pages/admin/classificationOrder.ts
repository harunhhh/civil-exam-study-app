export type ClassificationDrag = {
  kind: 'field' | 'subfield';
  id: number;
  fieldId: number | null;
};

// A drop may reorder only one list; it must never move a child to another parent.
export function droppedOrder(
  ids: number[],
  source: ClassificationDrag,
  target: ClassificationDrag,
) {
  if (source.kind !== target.kind || source.fieldId !== target.fieldId)
    return null;
  const from = ids.indexOf(source.id);
  const to = ids.indexOf(target.id);
  if (from < 0 || to < 0 || from === to) return null;
  const result = [...ids];
  result.splice(from, 1);
  result.splice(to, 0, source.id);
  return result;
}
