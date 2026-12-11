import { dateTimeFormat } from '../../utils/datetime.ts';
export type UserRole = 'learner' | 'admin';
export type PreviewUser = {
  id: number;
  loginId: string;
  name: string;
  role: UserRole;
  deletedAt: string | null;
  // パスワードを3回続けて間違えて、ログインが止まった日時（F19）。空なら止まっていない
  lockedAt?: string | null;
  targetGrade?: '1' | '2' | 'both' | null;
  isStudying?: boolean;
  // 編集画面を開いた時点の更新回数。保存で送り返すと、ほかの人が先に保存していたときに409になる
  version?: number;
  hasActiveSession?: boolean;
};
export type UserDraft = Omit<
  PreviewUser,
  'id' | 'deletedAt' | 'lockedAt' | 'targetGrade' | 'isStudying'
>;
export const targetGradeLabel = (grade: PreviewUser['targetGrade']) =>
  grade === 'both'
    ? '1級・2級の両方'
    : grade === null
      ? '未選択'
      : grade
        ? `${grade}級`
        : '未取得';
export const studyingLabel = (studying: PreviewUser['isStudying']) =>
  studying === true
    ? '学習中'
    : studying === false
      ? '学習中ではない'
      : '未取得';

export function prioritizeStudyingUsers(users: PreviewUser[]) {
  const priority = (user: PreviewUser) =>
    user.role === 'learner' && user.isStudying === true ? 0 : 1;
  return [...users].sort((a, b) => priority(a) - priority(b));
}

/** ユーザ一覧の並び替え（2 つまで組み合わせる） */
export type UserSortKey =
  'none' | 'studying' | 'name' | 'email' | 'grade' | 'role' | 'id';
export const userSortOptions: { value: UserSortKey; label: string }[] = [
  { value: 'studying', label: '学習中を先に' },
  { value: 'name', label: '氏名順' },
  { value: 'email', label: 'メール順' },
  { value: 'grade', label: '受ける級（1級→2級→両方→未選択）' },
  { value: 'role', label: '権限（学習者→管理者）' },
  { value: 'id', label: '登録順' },
];
const collator = new Intl.Collator('ja');
const gradeOrder = (grade: PreviewUser['targetGrade']) =>
  grade === '1' ? 0 : grade === '2' ? 1 : grade === 'both' ? 2 : 3;
const compareBy: Record<
  Exclude<UserSortKey, 'none'>,
  (a: PreviewUser, b: PreviewUser) => number
> = {
  studying: (a, b) =>
    Number(!(a.role === 'learner' && a.isStudying === true)) -
    Number(!(b.role === 'learner' && b.isStudying === true)),
  name: (a, b) => collator.compare(a.name, b.name),
  email: (a, b) => collator.compare(a.loginId, b.loginId),
  grade: (a, b) => gradeOrder(a.targetGrade) - gradeOrder(b.targetGrade),
  role: (a, b) => Number(a.role === 'admin') - Number(b.role === 'admin'),
  id: (a, b) => a.id - b.id,
};
/**
 * 先に指定した並び替えを優先し、同じ順位のときは次の並び替えで並べる。
 * どれでも同じなら元の順（API の順）を保つ。
 */
export function sortUsers(users: PreviewUser[], keys: UserSortKey[]) {
  const active = keys.filter(
    (key, index): key is Exclude<UserSortKey, 'none'> =>
      key !== 'none' && keys.indexOf(key) === index,
  );
  return [...users].sort((a, b) => {
    for (const key of active) {
      const order = compareBy[key](a, b);
      if (order) return order;
    }
    return 0;
  });
}
export const emptyUser = (): UserDraft => ({
  loginId: '',
  name: '',
  role: 'learner',
});
export const sampleUsers: PreviewUser[] = [
  {
    id: 1,
    loginId: 'sample-admin@example.com',
    deletedAt: null,
    name: 'サンプル管理者',
    role: 'admin',
  },
  {
    id: 2,
    loginId: 'sample-001@example.com',
    deletedAt: null,
    name: 'サンプル社員A',
    role: 'learner',
    targetGrade: '1',
    isStudying: true,
  },
  {
    id: 3,
    loginId: 'sample-002@example.com',
    deletedAt: null,
    name: 'サンプル社員B',
    role: 'learner',
    targetGrade: 'both',
    isStudying: false,
  },
  {
    id: 4,
    loginId: 'sample-003@example.com',
    deletedAt: null,
    name: 'サンプル社員C',
    role: 'learner',
    targetGrade: null,
    isStudying: true,
    lockedAt: new Date(Date.now() - 2 * 3600000).toISOString(),
  },
  {
    id: 5,
    loginId: 'deleted-sample@example.com',
    name: '削除済みサンプル社員',
    role: 'learner',
    deletedAt: new Date(Date.now() - 7 * 86400000).toISOString(),
  },
];
export const normalizeEmail = (email: string) => email.trim().toLowerCase();
export const canRestoreUser = (user: PreviewUser, now = Date.now()) =>
  user.deletedAt !== null &&
  Number.isFinite(Date.parse(user.deletedAt)) &&
  Date.parse(user.deletedAt) >= now - 365 * 86400000;
export const formatDeletedAt = (date: string) =>
  dateTimeFormat.format(new Date(date));
export const roleLabel = (role: UserRole) =>
  role === 'admin' ? '管理者' : '学習者';
export function filterUsers(
  users: PreviewUser[],
  query: string,
  role: UserRole | 'all',
  deleted = false,
  studying: 'all' | 'yes' | 'no' = 'all',
  grade: 'all' | '1' | '2' | 'both' | 'unset' = 'all',
) {
  const search = query.trim().toLocaleLowerCase();
  return users.filter(
    (user) =>
      Boolean(user.deletedAt) === deleted &&
      (role === 'all' || user.role === role) &&
      (studying === 'all' || user.isStudying === (studying === 'yes')) &&
      (grade === 'all' ||
        (grade === 'unset'
          ? user.targetGrade === null
          : user.targetGrade === grade ||
            ((grade === '1' || grade === '2') &&
              user.targetGrade === 'both'))) &&
      (!search ||
        user.loginId.toLocaleLowerCase().includes(search) ||
        user.name.toLocaleLowerCase().includes(search)),
  );
}
export type UserField = 'loginId' | 'password' | 'name' | 'role';
// field がないものは、どの欄とも結び付けずに一覧だけに出す
export type UserError = { field?: UserField; message: string };
const API_FIELDS: Record<string, UserField> = {
  email: 'loginId',
  password: 'password',
  name: 'name',
  role: 'role',
};
// API の失敗を、該当する欄つきのエラーにする（422 は項目名、409 はメールアドレスの重複）
export function serverUserErrors(
  messages: string[],
  error: unknown,
): UserError[] {
  const { status, fields } = (error ?? {}) as {
    status?: number;
    fields?: string[];
  };
  const field =
    (fields ?? []).map((name) => API_FIELDS[name]).find(Boolean) ??
    (status === 409 ? 'loginId' : undefined);
  return messages.map((message) => ({ field, message }));
}
export function validateUser(
  draft: UserDraft,
  users: PreviewUser[],
  excludeId?: number,
): UserError[] {
  const errors: UserError[] = [];
  const email = normalizeEmail(draft.loginId);
  if (!email)
    errors.push({
      field: 'loginId',
      message: 'メールアドレスを入力してください。',
    });
  else if (email.startsWith('@'))
    errors.push({
      field: 'loginId',
      message: '@より前を入力してください。',
    });
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    errors.push({
      field: 'loginId',
      message: '正しいメールアドレスを入力してください。',
    });
  else if (email.length > 255)
    errors.push({
      field: 'loginId',
      message: 'メールアドレスは255文字以内にしてください。',
    });
  else if (
    users.some(
      (user) =>
        user.id !== excludeId &&
        normalizeEmail(user.loginId) === email &&
        (excludeId !== undefined || !user.deletedAt),
    )
  )
    errors.push({
      field: 'loginId',
      message: 'このメールアドレスは既に使われています。',
    });
  if (!draft.name.trim())
    errors.push({ field: 'name', message: '氏名を入力してください。' });
  else if (draft.name.trim().length > 100)
    errors.push({
      field: 'name',
      message: '氏名は100文字以内にしてください。',
    });
  if (!['learner', 'admin'].includes(draft.role))
    errors.push({ field: 'role', message: '権限を選んでください。' });
  return errors;
}
