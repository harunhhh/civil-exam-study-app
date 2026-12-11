import { api } from './client';
import {
  normalizeEmail,
  type PreviewUser,
  type UserDraft,
  type UserRole,
} from '../pages/admin/userManagementPreview';
type ApiUser = {
  user_id: number;
  email: string;
  name: string;
  role: UserRole;
  deleted_at: string | null;
  locked_at: string | null;
  target_grade?: '1' | '2' | 'both' | null;
  is_studying?: boolean;
  has_active_session?: boolean;
  version: number;
};
const fromApi = (user: ApiUser): PreviewUser => ({
  id: user.user_id,
  loginId: user.email,
  name: user.name,
  role: user.role,
  deletedAt: user.deleted_at,
  lockedAt: user.locked_at,
  targetGrade: user.target_grade,
  isStudying: user.is_studying,
  hasActiveSession: user.has_active_session,
  version: user.version,
});
const details = (draft: UserDraft) => ({
  email: normalizeEmail(draft.loginId),
  name: draft.name.trim(),
  role: draft.role,
});
async function list(deleted: boolean) {
  const users: PreviewUser[] = [];
  for (let page = 1; ; page++) {
    const result = await api<{ items: ApiUser[]; total: number }>(
      `/admin/users?deleted=${deleted}&page=${page}&per_page=100`,
    );
    users.push(...result.items.map(fromApi));
    if (page * 100 >= result.total || !result.items.length) return users;
  }
}
export async function getUsers() {
  const [active, deleted] = await Promise.all([list(false), list(true)]);
  return [...active, ...deleted];
}
export async function createUser(draft: UserDraft, password: string) {
  return fromApi(
    await api<ApiUser>('/admin/users', {
      method: 'POST',
      body: JSON.stringify({ ...details(draft), password }),
    }),
  );
}
export async function previewUsersCsv(file: File) {
  const body = new FormData();
  body.append('file', file);
  const result = await api<{
    items: { email: string; name: string; role: UserRole }[];
  }>('/admin/users/csv-import?preview=true', { method: 'POST', body });
  return result.items;
}
export async function importUsersCsv(file: File) {
  const body = new FormData();
  body.append('file', file);
  const result = await api<{ items: ApiUser[] }>('/admin/users/csv-import', {
    method: 'POST',
    body,
  });
  return result.items.map(fromApi);
}
export async function updateUser(
  id: number,
  draft: UserDraft,
  version?: number,
) {
  return fromApi(
    await api<ApiUser>(`/admin/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ ...details(draft), version }),
    }),
  );
}
export const deleteUser = (id: number) =>
  api<void>(`/admin/users/${id}`, { method: 'DELETE' });
export async function restoreUser(id: number) {
  return fromApi(
    await api<ApiUser>(`/admin/users/${id}/restore`, { method: 'POST' }),
  );
}
export const resetUserPassword = (id: number, password: string) =>
  api<void>(`/admin/users/${id}/reset-password`, {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
export async function unlockUser(id: number) {
  return fromApi(
    await api<ApiUser>(`/admin/users/${id}/unlock`, { method: 'POST' }),
  );
}

export async function updateUserStudyStatus(
  id: number,
  isStudying: boolean,
  version: number,
) {
  return fromApi(
    await api<ApiUser>(`/admin/users/${id}/study-status`, {
      method: 'PATCH',
      body: JSON.stringify({ is_studying: isStudying, version }),
    }),
  );
}

export async function updateUserTargetGrade(
  id: number,
  targetGrade: PreviewUser['targetGrade'],
  version: number,
) {
  return fromApi(
    await api<ApiUser>(`/admin/users/${id}/target-grade`, {
      method: 'PATCH',
      body: JSON.stringify({ target_grade: targetGrade, version }),
    }),
  );
}
