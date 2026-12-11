import { api } from './client.ts';
import type { ManagedField } from '../pages/admin/fieldManagementPreview';

export type ManagedSubfield = {
  id: number;
  fieldId: number;
  name: string;
  theme: string;
  order: number;
};
type ApiSubfield = {
  subfield_id: number;
  field_id: number;
  name: string;
  theme: string;
  display_order: number;
};
const fromSubfield = (row: ApiSubfield): ManagedSubfield => ({
  id: row.subfield_id,
  fieldId: row.field_id,
  name: row.name,
  theme: row.theme,
  order: row.display_order,
});
async function pages<T>(path: string): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1; ; page++) {
    const result = await api<{ items: T[]; total: number }>(
      `${path}?page=${page}&per_page=100`,
    );
    rows.push(...result.items);
    if (!result.items.length || rows.length >= result.total) return rows;
  }
}
export async function getClassifications() {
  const [fields, subfields] = await Promise.all([
    pages<{ field_id: number; name: string; display_order: number }>(
      '/admin/fields',
    ),
    pages<ApiSubfield>('/admin/subfields'),
  ]);
  return {
    fields: fields.map((row): ManagedField => ({
      id: row.field_id,
      name: row.name,
      order: row.display_order,
    })),
    subfields: subfields.map(fromSubfield),
  };
}
export async function saveSubfield(
  row: Omit<ManagedSubfield, 'id'>,
  id?: number,
) {
  return fromSubfield(
    await api<ApiSubfield>(`/admin/subfields${id == null ? '' : `/${id}`}`, {
      method: id == null ? 'POST' : 'PUT',
      body: JSON.stringify({
        field_id: row.fieldId,
        name: row.name.trim(),
        theme: row.theme.trim(),
        display_order: row.order,
      }),
    }),
  );
}
export const deleteSubfield = (id: number) =>
  api<void>(`/admin/subfields/${id}`, { method: 'DELETE' });
export async function saveSubfieldOrder(fieldId: number, ids: number[]) {
  const result = await api<{ items: ApiSubfield[] }>('/admin/subfields/order', {
    method: 'PUT',
    body: JSON.stringify({ field_id: fieldId, subfield_ids: ids }),
  });
  return result.items.map(fromSubfield);
}
