import {
  canSelectStudyUser,
  selectedStudyUsers,
  applyStudySelection,
  applyGradeSelection,
  type BulkStudyFailure,
} from './bulkUserStudyStatus';
import { useHistoryLeave } from '../../navigation/usePageRoute';
import { useEffect, useRef, useState } from 'react';
import {
  getUsers,
  createUser,
  updateUser,
  deleteUser,
  restoreUser,
  resetUserPassword,
  updateUserStudyStatus,
  updateUserTargetGrade,
  unlockUser,
} from '../../api/users';
import { usePreviewAccess } from '../../components/PreviewAccessContext';
import {
  isPasswordLengthValid,
  PASSWORD_LENGTH_MESSAGE,
} from '../../passwordPolicy';
import {
  sampleUsers,
  normalizeEmail,
  canRestoreUser,
  emptyUser,
  validateUser,
  filterUsers,
  targetGradeLabel,
  studyingLabel,
  sortUsers,
  type UserSortKey,
  type PreviewUser,
  type UserDraft,
  type UserRole,
  serverUserErrors,
  type UserError,
  type UserField,
} from './userManagementPreview';
import { emailSuffix } from '../../registrationEmail';

const USERS_PER_PAGE = 10;
function emptyRegistrationUser(): UserDraft {
  return { ...emptyUser(), loginId: emailSuffix() };
}
export function useUserManagement({
  onHome,
  onMyPage,
  onExit,
  live = false,
  onSessionChange,
}: {
  live?: boolean;
  onSessionChange?: () => Promise<void>;
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
}) {
  const { onAdmin, currentUser } = usePreviewAccess();
  const [users, setUsers] = useState<PreviewUser[]>(() =>
    live ? [] : sampleUsers.map((user) => ({ ...user })),
  );
  const [loading, setLoading] = useState(live);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const operation = useRef(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!live) return;
    let active = true;
    getUsers()
      .then((value) => {
        if (active) {
          setUsers(value);
          setLoadError('');
        }
      })
      .catch((error: unknown) => {
        if (active)
          setLoadError(
            error instanceof Error
              ? error.message
              : '一覧を取得できませんでした。',
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [live, reload]);
  const locked = loading || busy || Boolean(loadError);
  function upsert(user: PreviewUser) {
    setUsers((prev) =>
      prev.some((row) => row.id === user.id)
        ? prev.map((row) => (row.id === user.id ? user : row))
        : [...prev, user],
    );
  }
  async function perform(
    action: () => Promise<void>,
    failure: (messages: string[], error: unknown) => void,
  ) {
    if (operation.current || locked) return;
    operation.current = true;
    setBusy(true);
    setNotice('');
    try {
      await action();
    } catch (error) {
      failure(
        [error instanceof Error ? error.message : '処理に失敗しました。'],
        error,
      );
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }
  async function toggleStudying(user: PreviewUser) {
    if (
      user.role !== 'learner' ||
      user.deletedAt ||
      user.isStudying === undefined
    )
      return;
    const next = !user.isStudying;
    if (!live) {
      upsert({ ...user, isStudying: next });
      setNotice(
        `${user.name}さんを「${studyingLabel(next)}」に設定しました（プレビュー内のみ）。`,
      );
      return;
    }
    const version = user.version;
    if (version === undefined) return;
    await perform(
      async () => {
        const result = await updateUserStudyStatus(user.id, next, version);
        upsert(result);
        setNotice(
          `${user.name}さんを「${studyingLabel(result.isStudying)}」に設定しました。`,
        );
      },
      (messages) => {
        setNotice(messages.join(' '));
      },
    );
  }
  async function changeTargetGrade(
    user: PreviewUser,
    grade: PreviewUser['targetGrade'],
  ) {
    if (
      user.role !== 'learner' ||
      user.deletedAt ||
      grade === undefined ||
      user.targetGrade === grade
    )
      return;
    if (!live) {
      upsert({ ...user, targetGrade: grade });
      setNotice(
        `${user.name}さんの受ける級を「${targetGradeLabel(grade)}」に変更しました（プレビュー内のみ）。`,
      );
      return;
    }
    const version = user.version;
    if (version === undefined) return;
    await perform(
      async () => {
        const result = await updateUserTargetGrade(user.id, grade, version);
        upsert(result);
        setNotice(
          `${user.name}さんの受ける級を「${targetGradeLabel(result.targetGrade)}」に変更しました。`,
        );
      },
      (messages) => setNotice(messages.join(' ')),
    );
  }
  const nextId = useRef(Math.max(...sampleUsers.map((user) => user.id)) + 1);
  const [deletedOnly, setDeletedOnly] = useState(false);
  const [create, setCreate] = useState(emptyRegistrationUser);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selected = users.find((user) => user.id === selectedId);
  const [edit, setEdit] = useState<UserDraft>(emptyUser);
  const [createDirty, setCreateDirty] = useState(false);
  const [editDirty, setEditDirty] = useState(false);
  const [query, setQuery] = useState('');
  const [role, setRole] = useState<UserRole | 'all'>('all');
  const [listPage, setListPage] = useState(1);
  const [studying, setStudying] = useState<'all' | 'yes' | 'no'>('all');
  // 並び替え：1 つ目を優先し、同じなら 2 つ目で並べる
  const [sortKeys, setSortKeys] = useState<[UserSortKey, UserSortKey]>([
    'studying',
    'none',
  ]);
  const [grade, setGrade] = useState<'all' | '1' | '2' | 'both' | 'unset'>(
    'all',
  );
  const listDialog = useRef<HTMLDialogElement>(null);
  const [checkedIds, setCheckedIds] = useState<number[]>([]);
  const [bulkGrade, setBulkGrade] = useState<'1' | '2' | 'both' | ''>('1');
  const [bulkFailures, setBulkFailures] = useState<BulkStudyFailure[]>([]);
  const [createErrors, setCreateErrors] = useState<UserError[]>([]);
  const [editErrors, setEditErrors] = useState<UserError[]>([]);
  // まちがいのある欄は、枠を赤くして目立たせる
  const invalid = (errors: UserError[], field: UserField) =>
    errors.some((error) => error.field === field) || undefined;
  const [notice, setNotice] = useState('');
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [resetPassword, setResetPassword] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);
  const resetRef = useRef<HTMLInputElement>(null);
  const createErrorsRef = useRef<HTMLDivElement>(null);
  const editErrorsRef = useRef<HTMLDivElement>(null);
  const editTitleRef = useRef<HTMLHeadingElement>(null);
  const filteredUsers = filterUsers(
    users,
    query,
    role,
    deletedOnly,
    studying,
    grade,
  );
  const orderedUsers = sortUsers(
    filteredUsers,
    // 削除済みの一覧では、学習中を先にする並び替えは使わない
    deletedOnly ? sortKeys.filter((key) => key !== 'studying') : sortKeys,
  );
  const pageCount = Math.max(
    1,
    Math.ceil(filteredUsers.length / USERS_PER_PAGE),
  );
  const currentPage = Math.min(listPage, pageCount);
  const pageStartIndex = (currentPage - 1) * USERS_PER_PAGE;
  const shown = orderedUsers.slice(
    pageStartIndex,
    pageStartIndex + USERS_PER_PAGE,
  );
  const pageStart = filteredUsers.length === 0 ? 0 : pageStartIndex + 1;
  const pageEnd = pageStartIndex + shown.length;
  const bulkUsers = selectedStudyUsers(users, checkedIds, live);
  const pageSelectable = shown.filter((user) => canSelectStudyUser(user, live));
  const allPageChecked =
    pageSelectable.length > 0 &&
    pageSelectable.every((user) => checkedIds.includes(user.id));
  const hiddenSelectedCount = bulkUsers.filter(
    (user) => !shown.some((row) => row.id === user.id),
  ).length;
  function checkUser(id: number, checked: boolean) {
    setCheckedIds((previous) =>
      checked
        ? [...new Set([...previous, id])]
        : previous.filter((value) => value !== id),
    );
    setBulkFailures([]);
  }
  async function changeBulkStudy(next: boolean) {
    if (operation.current || locked || !bulkUsers.length) return;
    const title = next ? '学習中にする' : '学習中から外す';
    if (
      !window.confirm(
        `選択した${bulkUsers.length}人をまとめて「${title}」に変更しますか？\n${bulkUsers
          .slice(0, 10)
          .map((user) => `${user.name}（${user.loginId}）`)
          .join(
            '\n',
          )}${bulkUsers.length > 10 ? `\nほか${bulkUsers.length - 10}人（対象者一覧で確認できます）` : ''}\n同じ状態の人は変更しません。`,
      )
    )
      return;
    setBulkFailures([]);
    await perform(
      async () => {
        const result = await applyStudySelection(
          bulkUsers,
          next,
          async (user, value) =>
            live
              ? updateUserStudyStatus(user.id, value, user.version!)
              : { ...user, isStudying: value },
          upsert,
        );
        const completed = new Set(result.completed);
        setCheckedIds((previous) =>
          previous.filter((id) => !completed.has(id)),
        );
        setBulkFailures(result.failures);
        setNotice(
          `${result.changed}人を「${studyingLabel(next)}」に変更しました。変更不要 ${result.unchanged}人、未完了 ${result.failures.length}人。${live ? '' : '（プレビュー内のみ）'}${result.failures.length ? '未完了の人は選択を残しています。一覧を更新して状態を確認してください。' : ''}`,
        );
      },
      (messages) => setNotice(messages.join(' ')),
    );
  }
  async function changeBulkGrade() {
    if (
      operation.current ||
      locked ||
      !bulkUsers.length ||
      bulkUsers.some((user) => user.targetGrade === undefined)
    )
      return;
    const next = bulkGrade || null;
    if (
      !window.confirm(
        `選択した${bulkUsers.length}人の受ける級を「${targetGradeLabel(next)}」に変更しますか？\n${bulkUsers
          .slice(0, 10)
          .map((user) => `${user.name}（${user.loginId}）`)
          .join(
            '\n',
          )}${bulkUsers.length > 10 ? `\nほか${bulkUsers.length - 10}人（対象者一覧で確認できます）` : ''}\n同じ級の人は変更しません。学習状況は変更しません。`,
      )
    )
      return;
    setBulkFailures([]);
    await perform(
      async () => {
        const result = await applyGradeSelection(
          bulkUsers,
          next,
          async (user, value) =>
            live
              ? updateUserTargetGrade(user.id, value, user.version!)
              : { ...user, targetGrade: value },
          upsert,
        );
        const completed = new Set(result.completed);
        setCheckedIds((previous) =>
          previous.filter((id) => !completed.has(id)),
        );
        setBulkFailures(result.failures);
        setNotice(
          `${result.changed}人の受ける級を「${targetGradeLabel(next)}」に変更しました。変更不要 ${result.unchanged}人、未完了 ${result.failures.length}人。${live ? '' : '（プレビュー内のみ）'}${result.failures.length ? '未完了の人は選択を残しています。一覧を更新して状態を確認してください。' : ''}`,
        );
      },
      (messages) => setNotice(messages.join(' ')),
    );
  }
  const activeUserCount = users.filter((user) => !user.deletedAt).length;
  const deletedUserCount = users.length - activeUserCount;
  useEffect(() => {
    if (createErrors.length) createErrorsRef.current?.focus();
  }, [createErrors]);
  useEffect(() => {
    if (editErrors.length) editErrorsRef.current?.focus();
  }, [editErrors]);
  useEffect(() => {
    if (selectedId !== null) editTitleRef.current?.focus();
  }, [selectedId]);
  useHistoryLeave(leave);
  function leave(callback: () => void) {
    if (operation.current) return;
    if (
      (createDirty || editDirty) &&
      !window.confirm(
        '入力中の変更を破棄して移動しますか？DBには保存されていません。',
      )
    )
      return;
    callback();
  }
  function choose(id: number) {
    if (id === selectedId) {
      listDialog.current?.close();
      return;
    }
    if (editDirty && !window.confirm('選択中のユーザの編集を破棄しますか？'))
      return;
    const user = users.find((row) => row.id === id);
    if (!user) return;
    if (resetRef.current) resetRef.current.value = '';
    setSelectedId(id);
    setEdit({ loginId: user.loginId, name: user.name, role: user.role });
    setEditDirty(false);
    setEditErrors([]);
    setResetPassword(false);
    setNotice('');
    // 1 回目は選ぶだけ。同じ行をもう一度押す（ダブルクリック）か、下のボタンで編集・削除へ進む
  }
  function updateCreate(update: Partial<UserDraft>) {
    setCreate((prev) => ({ ...prev, ...update }));
    setCreateDirty(true);
    setCreateErrors([]);
  }
  function updateEdit(update: Partial<UserDraft>) {
    setEdit((prev) => ({ ...prev, ...update }));
    setEditDirty(true);
    setEditErrors([]);
  }
  function submitNew() {
    const registration = { ...create, loginId: normalizeEmail(create.loginId) };
    const errors = validateUser(registration, users);
    if (!passwordRef.current?.value)
      errors.push({
        field: 'password',
        message: 'パスワードを入力してください。',
      });
    if (
      passwordRef.current?.value &&
      !isPasswordLengthValid(passwordRef.current.value)
    )
      errors.push({ field: 'password', message: PASSWORD_LENGTH_MESSAGE });
    setCreateErrors(errors);
    if (errors.length) return;
    const archived = users.find(
      (user) =>
        user.deletedAt &&
        normalizeEmail(user.loginId) === normalizeEmail(registration.loginId),
    );
    if (archived && !canRestoreUser(archived)) {
      setCreateErrors([
        {
          field: 'loginId',
          message: '復元期間を過ぎています。管理者に確認してください。',
        },
      ]);
      return;
    }
    if (
      archived &&
      !window.confirm(
        '削除済みのユーザを復元し、過去の履歴を引き継ぎます。氏名・権限・パスワードは新しい入力内容に変更します。進めますか？',
      )
    )
      return;
    if (live) {
      void perform(
        async () => {
          const user = await createUser(
            registration,
            passwordRef.current?.value ?? '',
          );
          upsert(user);
          setListPage(1);
          if (archived?.id === selectedId) resetSelection();
          if (passwordRef.current) passwordRef.current.value = '';
          setCreate(emptyRegistrationUser());
          setCreateDirty(false);
          setShowCreatePassword(false);
          setNotice(
            archived
              ? '削除済みユーザを復元して登録内容を保存しました。'
              : `${user.name}さんを登録しました。`,
          );
        },
        (messages, error) => setCreateErrors(serverUserErrors(messages, error)),
      );
      return;
    }
    const user = {
      id: archived?.id ?? nextId.current++,
      loginId: normalizeEmail(registration.loginId),
      name: create.name.trim(),
      role: create.role,
      deletedAt: null,
    };
    setUsers((prev) =>
      archived
        ? prev.map((row) => (row.id === archived.id ? user : row))
        : [...prev, user],
    );
    setListPage(1);
    if (archived?.id === selectedId) {
      setSelectedId(null);
      setEdit(emptyUser());
      setEditDirty(false);
      setResetPassword(false);
    }

    if (passwordRef.current) passwordRef.current.value = '';
    setCreate(emptyRegistrationUser());
    setCreateDirty(false);
    setShowCreatePassword(false);
    setNotice(
      archived
        ? '削除済みのユーザを復元しました（過去の履歴を引き継ぎます）。これはプレビュー内のみの反映です。パスワードは保存していません。'
        : `${user.name}さんをプレビューの一覧に追加しました。実際のアカウントは未登録です。パスワードは保存していません。`,
    );
  }
  function submitEdit() {
    if (!selected || selected.deletedAt) return;
    const errors = validateUser(edit, users, selected.id);
    if (resetPassword && !resetRef.current?.value)
      errors.push({
        field: 'password',
        message: '新しいパスワードを入力してください。',
      });
    if (
      resetPassword &&
      resetRef.current?.value &&
      !isPasswordLengthValid(resetRef.current.value)
    )
      errors.push({ field: 'password', message: PASSWORD_LENGTH_MESSAGE });
    setEditErrors(errors);
    if (errors.length) return;
    if (live) {
      void perform(
        async () => {
          const user = await updateUser(selected.id, edit, selected.version);
          upsert(user);
          setEdit({ loginId: user.loginId, name: user.name, role: user.role });
          setEditDirty(false);
          if (resetPassword) {
            try {
              await resetUserPassword(
                selected.id,
                resetRef.current?.value ?? '',
              );
            } catch (error) {
              setEditDirty(true);
              setEditErrors([
                {
                  field: 'password',
                  message: `氏名・メール・権限の編集は保存済みですが、パスワードは変更できませんでした。${error instanceof Error ? error.message : ''}`,
                },
              ]);
              if (user.id === currentUser?.id) await onSessionChange?.();
              return;
            }
            // パスワードを再設定すると、サーバーでロックも解除される（F19）
            upsert({ ...user, lockedAt: null });
          }
          if (resetRef.current) resetRef.current.value = '';
          setResetPassword(false);
          setNotice(
            resetPassword
              ? '編集内容と新しいパスワードを保存しました。'
              : '編集内容を保存しました。',
          );
          if (user.id === currentUser?.id) await onSessionChange?.();
        },
        (messages, error) => setEditErrors(serverUserErrors(messages, error)),
      );
      return;
    }
    setUsers((prev) =>
      prev.map((user) =>
        user.id === selected.id
          ? {
              ...user,
              loginId: normalizeEmail(edit.loginId),
              name: edit.name.trim(),
              role: edit.role,
              lockedAt: resetPassword ? null : user.lockedAt,
            }
          : user,
      ),
    );
    if (resetRef.current) resetRef.current.value = '';
    setEdit((prev) => ({
      ...prev,
      loginId: normalizeEmail(prev.loginId),
      name: prev.name.trim(),
    }));
    setEditDirty(false);
    setResetPassword(false);
    setNotice(
      resetPassword
        ? '編集内容をプレビューに反映しました。パスワードリセットは入力確認のみで、実際には変更していません。'
        : '編集内容をプレビューの一覧に反映しました。DBには保存されていません。',
    );
  }
  function remove() {
    if (!selected || selected.deletedAt) return;
    // ボタンは押せるようにしておき、削除できない理由を通知で伝える
    if (live && selected.id === currentUser?.id) {
      setNotice('ログイン中の自分自身は削除できません。');
      return;
    }
    if (
      !window.confirm(
        live
          ? `${selected.name}さん（${selected.loginId}）を削除済みにしますか？ログインを停止し、履歴を保持します。編集中の内容は破棄します。`
          : `${selected.name}さん（${selected.loginId}）を削除済みにしますか？今回はプレビュー内だけの操作です。編集中の内容は破棄します。`,
      )
    )
      return;
    if (live) {
      void perform(
        async () => {
          await deleteUser(selected.id);
          upsert({ ...selected, deletedAt: new Date().toISOString() });
          setListPage(1);
          resetSelection();
          setNotice(
            '削除済みにしました。対象のユーザのログインは無効になりました。',
          );
        },
        (messages) => setNotice(messages.join(' ')),
      );
      return;
    }
    setUsers((prev) =>
      prev.map((user) =>
        user.id === selected.id
          ? { ...user, deletedAt: new Date().toISOString() }
          : user,
      ),
    );
    setListPage(1);
    if (resetRef.current) resetRef.current.value = '';
    setSelectedId(null);
    setEdit(emptyUser());
    setEditDirty(false);
    setEditErrors([]);
    setResetPassword(false);
    setNotice(
      'プレビュー内で削除済みにしました。削除済み一覧から復元できます。実際のログイン状態・DBは変更していません。',
    );
  }
  function resetSelection() {
    if (resetRef.current) resetRef.current.value = '';
    setSelectedId(null);
    setEdit(emptyUser());
    setEditDirty(false);
    setEditErrors([]);
    setResetPassword(false);
  }
  function changeList(deleted: boolean) {
    if (deleted === deletedOnly) return;
    if (
      editDirty &&
      !window.confirm('未保存の編集を破棄して一覧を切り替えますか？')
    )
      return;
    resetSelection();
    setDeletedOnly(deleted);
    setListPage(1);
    setNotice('');
  }
  function changePage(nextPage: number) {
    const targetPage = Math.min(Math.max(nextPage, 1), pageCount);
    if (targetPage === currentPage) return;
    if (
      editDirty &&
      !window.confirm('未保存の編集を破棄してページを切り替えますか？')
    )
      return;
    resetSelection();
    setListPage(targetPage);
    setNotice('');
  }
  function restore() {
    if (!selected?.deletedAt) return;
    if (!canRestoreUser(selected)) {
      setNotice('復元期間を過ぎています。管理者に確認してください。');
      return;
    }
    if (
      !window.confirm(
        `${selected.name}さんを復元しますか？既存の氏名・権限・パスワードと履歴を引き継ぎます。`,
      )
    )
      return;
    if (live) {
      void perform(
        async () => {
          upsert(await restoreUser(selected.id));
          setListPage(1);
          resetSelection();
          setNotice('ユーザを復元しました。過去の履歴を引き継ぎます。');
        },
        (messages) => setNotice(messages.join(' ')),
      );
      return;
    }
    setUsers((prev) =>
      prev.map((user) =>
        user.id === selected.id ? { ...user, deletedAt: null } : user,
      ),
    );
    setListPage(1);
    resetSelection();
    setNotice(
      'プレビュー内で復元しました。過去の履歴を引き継ぐ想定です。実際のログイン状態・DBは変更していません。',
    );
  }
  function unlock() {
    if (!selected?.lockedAt || selected.deletedAt) return;
    if (
      !window.confirm(
        `${selected.name}さんのログインのロックを解除しますか？もう一度ログインできるようになります。`,
      )
    )
      return;
    if (live) {
      void perform(
        async () => {
          upsert(await unlockUser(selected.id));
          setNotice(`${selected.name}さんのロックを解除しました。`);
        },
        (messages) => setNotice(messages.join(' ')),
      );
      return;
    }
    setUsers((prev) =>
      prev.map((user) =>
        user.id === selected.id ? { ...user, lockedAt: null } : user,
      ),
    );
    setNotice(
      'プレビュー内でロックを解除しました。実際のログイン状態・DBは変更していません。',
    );
  }
  return {
    activeUserCount,
    allPageChecked,
    bulkFailures,
    bulkGrade,
    bulkUsers,
    busy,
    changeBulkGrade,
    changeBulkStudy,
    changeList,
    changePage,
    changeTargetGrade,
    checkUser,
    checkedIds,
    choose,
    create,
    createErrors,
    createErrorsRef,
    currentPage,
    currentUser,
    deletedOnly,
    deletedUserCount,
    edit,
    editErrors,
    editErrorsRef,
    editTitleRef,
    filteredUsers,
    grade,
    hiddenSelectedCount,
    invalid,
    leave,
    listDialog,
    live,
    loadError,
    loading,
    locked,
    notice,
    onAdmin,
    onExit,
    onHome,
    onMyPage,
    pageCount,
    pageEnd,
    pageSelectable,
    pageStart,
    passwordRef,
    perform,
    query,
    remove,
    resetPassword,
    resetRef,
    resetSelection,
    restore,
    role,
    selected,
    selectedId,
    setBulkFailures,
    setBulkGrade,
    setCheckedIds,
    setCreateDirty,
    setCreateErrors,
    setEditDirty,
    setEditErrors,
    setGrade,
    setListPage,
    setLoading,
    setNotice,
    setQuery,
    setReload,
    setResetPassword,
    setRole,
    setShowCreatePassword,
    setSortKeys,
    setStudying,
    setUsers,
    showCreatePassword,
    shown,
    sortKeys,
    studying,
    submitEdit,
    submitNew,
    toggleStudying,
    unlock,
    updateCreate,
    updateEdit,
  };
}
