import { api } from './client';
import type { ManagedField } from '../pages/admin/fieldManagementPreview';
type ApiField = { field_id: number; name: string; display_order: number };
const fromApi = (field: ApiField): ManagedField => ({
  id: field.field_id,
  name: field.name,
  order: field.display_order,
});
export async function createField(name: string, order: number) {
  return fromApi(
    await api<ApiField>('/admin/fields', {
      method: 'POST',
      body: JSON.stringify({ name: name.trim(), display_order: order }),
    }),
  );
}
export async function updateField(field: ManagedField, name: string) {
  return fromApi(
    await api<ApiField>(`/admin/fields/${field.id}`, {
      method: 'PUT',
      body: JSON.stringify({ name: name.trim(), display_order: field.order }),
    }),
  );
}
export const deleteField = (id: number) =>
  api<void>(`/admin/fields/${id}`, { method: 'DELETE' });
export async function saveFieldOrder(fields: ManagedField[]) {
  const result = await api<{ items: ApiField[] }>('/admin/fields/order', {
    method: 'PUT',
    body: JSON.stringify({ field_ids: fields.map((field) => field.id) }),
  });
  return result.items.map(fromApi);
}
