import type { PreviewUser } from './userManagementPreview';

export function canSelectStudyUser(user: PreviewUser, live: boolean) {
  return (
    user.role === 'learner' &&
    !user.deletedAt &&
    typeof user.isStudying === 'boolean' &&
    (!live || user.version !== undefined)
  );
}
export function selectedStudyUsers(
  users: PreviewUser[],
  ids: number[],
  live: boolean,
) {
  const selected = new Set(ids);
  return users.filter(
    (user) => selected.has(user.id) && canSelectStudyUser(user, live),
  );
}
export type BulkStudyFailure = { id: number; name: string; message: string };
async function applyUserSelection<
  T extends boolean | '1' | '2' | 'both' | null,
>(
  users: PreviewUser[],
  next: T,
  update: (user: PreviewUser, next: T) => Promise<PreviewUser>,
  onUpdated: (user: PreviewUser) => void,
  field: 'isStudying' | 'targetGrade',
) {
  const completed: number[] = [];
  const failures: BulkStudyFailure[] = [];
  let changed = 0;
  let unchanged = 0;
  for (let index = 0; index < users.length; index++) {
    const user = users[index];
    if (user[field] === next) {
      completed.push(user.id);
      unchanged++;
      continue;
    }
    try {
      const result = await update(user, next);
      onUpdated(result);
      completed.push(user.id);
      changed++;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : '更新できませんでした。';
      failures.push({ id: user.id, name: user.name, message });
      const status = (error as { status?: number } | null)?.status;
      if (status === 401 || status === 403) {
        failures.push(
          ...users.slice(index + 1).map((row) => ({
            id: row.id,
            name: row.name,
            message: '認証・権限を確認できないため更新していません。',
          })),
        );
        break;
      }
    }
  }
  return { completed, changed, unchanged, failures };
}

export function applyStudySelection(
  users: PreviewUser[],
  next: boolean,
  update: (user: PreviewUser, next: boolean) => Promise<PreviewUser>,
  onUpdated: (user: PreviewUser) => void,
) {
  return applyUserSelection(users, next, update, onUpdated, 'isStudying');
}
export type BulkTargetGrade = Exclude<PreviewUser['targetGrade'], undefined>;
export function applyGradeSelection(
  users: PreviewUser[],
  next: BulkTargetGrade,
  update: (user: PreviewUser, next: BulkTargetGrade) => Promise<PreviewUser>,
  onUpdated: (user: PreviewUser) => void,
) {
  return applyUserSelection(users, next, update, onUpdated, 'targetGrade');
}
