import PermanentDeleteButton from '../../components/PermanentDeleteButton';
import { canSelectStudyUser } from './bulkUserStudyStatus';
import LearnerHeader from '../../components/LearnerHeader';
import FloatingNotice from '../../components/FloatingNotice';
import LocalImage from '../../components/LocalImage';
import {
  PASSWORD_LENGTH_MESSAGE,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from '../../passwordPolicy';
import {
  canRestoreUser,
  formatDeletedAt,
  roleLabel,
  targetGradeLabel,
  studyingLabel,
  userSortOptions,
  type UserSortKey,
  type PreviewUser,
  type UserRole,
} from './userManagementPreview';
import EmailInput from '../../components/EmailInput';
import {
  Button,
  Dialog,
  DialogHeader,
  Field,
  Input,
  Message,
  SearchInput,
  Select,
} from '../../components/ui';
import UserCsvImport from './UserCsvImport';
import UserRegistrationMethods from './UserRegistrationMethods';
import '../../styles/user-management.css';
import { useUserManagement } from './useUserManagement';

export default function A02UserManagementPage(
  props: Parameters<typeof useUserManagement>[0],
) {
  const {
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
  } = useUserManagement(props);

  return (
    <div className="home-page">
      <a className="skip-link" href="#users-main">
        本文へ移動
      </a>
      <LearnerHeader
        activePage="admin"
        onHome={() => leave(onHome)}
        onMyPage={() => leave(onMyPage)}
        onExit={() => leave(onExit)}
        onAdminNavigate={() => leave(onAdmin)}
      />
      <main id="users-main" className="home-content users-content">
        <div className="home-preview-note">
          {live ? (
            <>
              ユーザ管理 <span>操作内容はDBに保存されます。</span>
            </>
          ) : (
            <>
              開発用プレビュー{' '}
              <span>ユーザはサンプルです。操作はDBに反映されません。</span>
            </>
          )}
        </div>
        <div className="admin-title-row">
          <div>
            <p className="home-eyebrow">みんなが学べる準備を。</p>
            <h1 data-page-title tabIndex={-1}>
              ユーザ管理
            </h1>
            <p>新規登録と、一覧から選んだユーザの編集・削除ができます。</p>
          </div>
          <Button
            className="mypage-back"
            type="button"
            variant="secondary"
            onClick={() => leave(onAdmin)}
          >
            ← 管理者メニューへ
          </Button>
        </div>
        <FloatingNotice message={notice} onDismiss={() => setNotice('')} />
        {loading && <p role="status">利用者一覧を読み込んでいます…</p>}
        {busy && <p role="status">保存処理中です…</p>}
        {loadError && (
          <div role="alert">
            {loadError}
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setLoading(true);
                setReload((value) => value + 1);
              }}
            >
              再読み込み
            </Button>
          </div>
        )}
        <section className="quiz-card user-directory-entry">
          <div>
            <h2>利用者一覧</h2>
            <p>
              利用中 {activeUserCount}人 ／ 削除済み {deletedUserCount}人
            </p>
            {selected && (
              <p>
                選択中：<strong>{selected.name}</strong>（{selected.loginId}）
              </p>
            )}
          </div>
          <Button
            type="button"
            variant="primary"
            className="dialog-primary"
            disabled={loading || busy}
            onClick={() => listDialog.current?.showModal()}
          >
            利用者一覧を開く
          </Button>
        </section>
        <fieldset disabled={locked} className="user-operation-lock">
          <legend className="visually-hidden">ユーザ管理の操作</legend>
          <div className="users-layout">
            <section className="quiz-card user-panel">
              <h2>新規登録</h2>
              <UserRegistrationMethods
                disabled={locked}
                manual={
                  <>
                    <p className="chart-footnote">{PASSWORD_LENGTH_MESSAGE}</p>
                    <form
                      noValidate
                      onSubmit={(event) => {
                        event.preventDefault();
                        submitNew();
                      }}
                    >
                      <Field>
                        メールアドレス
                        <EmailInput
                          autoComplete="off"
                          maxLength={255}
                          value={create.loginId}
                          aria-invalid={invalid(createErrors, 'loginId')}
                          onChange={(event) =>
                            updateCreate({ loginId: event.target.value })
                          }
                        />
                      </Field>
                      <Field htmlFor="create-password">
                        パスワード
                        <Input
                          id="create-password"
                          ref={passwordRef}
                          aria-invalid={invalid(createErrors, 'password')}
                          type={showCreatePassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          minLength={PASSWORD_MIN_LENGTH}
                          maxLength={PASSWORD_MAX_LENGTH}
                          onChange={() => {
                            setCreateDirty(true);
                            setCreateErrors([]);
                          }}
                        />
                      </Field>
                      <Button
                        className="user-password-toggle"
                        type="button"
                        variant="secondary"
                        aria-controls="create-password"
                        aria-pressed={showCreatePassword}
                        onClick={() => setShowCreatePassword((value) => !value)}
                      >
                        {showCreatePassword
                          ? 'パスワードを隠す'
                          : 'パスワードを表示'}
                      </Button>
                      <Field>
                        氏名
                        <Input
                          type="text"
                          autoComplete="off"
                          maxLength={100}
                          value={create.name}
                          aria-invalid={invalid(createErrors, 'name')}
                          onChange={(event) =>
                            updateCreate({ name: event.target.value })
                          }
                        />
                      </Field>
                      <Field as="div">
                        権限
                        <Select
                          label="権限"
                          value={create.role}
                          onValueChange={(val) =>
                            updateCreate({
                              role: val as UserRole,
                            })
                          }
                        >
                          <option value="learner">学習者</option>
                          <option value="admin">管理者</option>
                        </Select>
                      </Field>
                      {createErrors.length > 0 && (
                        <Message
                          as="div"
                          tone="error"
                          tabIndex={-1}
                          ref={createErrorsRef}
                        >
                          <ul>
                            {createErrors.map((error) => (
                              <li key={error.message}>{error.message}</li>
                            ))}
                          </ul>
                        </Message>
                      )}
                      <Button
                        className="dialog-primary user-action"
                        type="submit"
                        variant="primary"
                      >
                        {live ? '追加' : '追加（プレビュー内）'}
                      </Button>
                    </form>
                  </>
                }
                csv={
                  <UserCsvImport
                    live={live}
                    locked={locked}
                    perform={perform}
                    onImported={(added) => {
                      setUsers((previous) => [...previous, ...added]);
                      setListPage(1);
                      setNotice(`${added.length}件のユーザを登録しました。`);
                    }}
                  />
                }
              />
            </section>
            <section className="quiz-card user-panel">
              <h2 ref={editTitleRef} tabIndex={-1}>
                編集
              </h2>
              {selected && !selected.deletedAt ? (
                <>
                  <p className="user-selected">
                    選択中：{selected.name}
                    <small>メール：{selected.loginId}</small>
                    {selected.role === 'learner' && (
                      <>
                        <small>
                          受ける級：{targetGradeLabel(selected.targetGrade)}
                        </small>
                        <small>
                          学習状況：{studyingLabel(selected.isStudying)}
                        </small>
                        <small>
                          受ける級・学習状況は一覧から変更できます。
                        </small>
                      </>
                    )}
                  </p>
                  {selected.lockedAt && (
                    <div className="user-lock-notice" role="status">
                      <p>
                        <strong>ログインがロックされています</strong>
                        <small>
                          パスワードを3回続けて間違えたため、
                          {formatDeletedAt(selected.lockedAt)}
                          からログインできません。時間がたっても自動では解除されません。パスワードを再設定しても解除されます。
                        </small>
                      </p>
                      <Button
                        className="user-action"
                        type="button"
                        variant="secondary"
                        onClick={unlock}
                      >
                        {live
                          ? 'ロックを解除する'
                          : 'ロックを解除する（プレビュー内）'}
                      </Button>
                    </div>
                  )}
                  {live && selected.id === currentUser?.id && (
                    <p className="chart-footnote">
                      自分のメールアドレス・権限・パスワードを変更すると、再ログインが必要です。
                    </p>
                  )}
                  <form
                    noValidate
                    onSubmit={(event) => {
                      event.preventDefault();
                      submitEdit();
                    }}
                  >
                    <Field>
                      メールアドレス
                      <Input
                        type="email"
                        autoComplete="off"
                        maxLength={255}
                        value={edit.loginId}
                        aria-invalid={invalid(editErrors, 'loginId')}
                        onChange={(event) =>
                          updateEdit({ loginId: event.target.value })
                        }
                      />
                    </Field>
                    <Field>
                      氏名
                      <Input
                        type="text"
                        autoComplete="off"
                        maxLength={100}
                        value={edit.name}
                        aria-invalid={invalid(editErrors, 'name')}
                        onChange={(event) =>
                          updateEdit({ name: event.target.value })
                        }
                      />
                    </Field>
                    <Field as="div">
                      権限
                      <Select
                        label="権限"
                        value={edit.role}
                        onValueChange={(val) =>
                          updateEdit({ role: val as UserRole })
                        }
                      >
                        <option value="learner">学習者</option>
                        <option value="admin">管理者</option>
                      </Select>
                    </Field>
                    <label className="user-reset-toggle">
                      <input
                        type="checkbox"
                        checked={resetPassword}
                        onChange={(event) => {
                          if (resetRef.current) resetRef.current.value = '';
                          setResetPassword(event.target.checked);
                          setEditDirty(true);
                          setEditErrors([]);
                        }}
                      />
                      パスワードをリセットする
                    </label>
                    {resetPassword && (
                      <Field>
                        新しいパスワード
                        <Input
                          type="password"
                          autoComplete="new-password"
                          minLength={PASSWORD_MIN_LENGTH}
                          maxLength={PASSWORD_MAX_LENGTH}
                          ref={resetRef}
                          aria-invalid={invalid(editErrors, 'password')}
                          onChange={() => {
                            setEditDirty(true);
                            setEditErrors([]);
                          }}
                        />
                        <small>
                          {PASSWORD_LENGTH_MESSAGE}
                          現在のパスワードは表示しません。
                        </small>
                      </Field>
                    )}
                    {editErrors.length > 0 && (
                      <Message
                        as="div"
                        tone="error"
                        ref={editErrorsRef}
                        tabIndex={-1}
                      >
                        <ul>
                          {editErrors.map((error) => (
                            <li key={error.message}>{error.message}</li>
                          ))}
                        </ul>
                      </Message>
                    )}
                    <Button
                      className="dialog-primary user-action"
                      type="submit"
                      variant="primary"
                    >
                      {live ? '保存' : '保存（プレビュー内）'}
                    </Button>
                  </form>
                </>
              ) : (
                <p className="user-empty">
                  {selected?.deletedAt
                    ? '削除済みユーザは編集できません。先に復元してください。'
                    : '「利用者一覧を開く」から編集するユーザを選んでください。'}
                </p>
              )}
            </section>
            <section className="quiz-card user-panel">
              <h2>{selected?.deletedAt ? '復元' : '削除'}</h2>
              {selected ? (
                <>
                  <p>対象のユーザを確認してください。</p>
                  <dl className="user-delete-summary">
                    <div>
                      <dt>メールアドレス</dt>
                      <dd>{selected.loginId}</dd>
                    </div>
                    <div>
                      <dt>氏名</dt>
                      <dd>{selected.name}</dd>
                    </div>
                    <div>
                      <dt>権限</dt>
                      <dd>{roleLabel(selected.role)}</dd>
                    </div>
                  </dl>
                  <p className="chart-footnote">
                    {selected.deletedAt
                      ? `削除日時：${formatDeletedAt(selected.deletedAt)}`
                      : '削除しても履歴は保持されます。1年以内なら復元でき、1年経過後はサーバー処理で完全削除されます。'}
                  </p>
                  {live &&
                    !selected.deletedAt &&
                    selected.id === currentUser?.id && (
                      <p className="chart-footnote">
                        ログイン中の自分自身は削除できません。
                      </p>
                    )}
                  <Button
                    className="user-delete-button user-action"
                    type="button"
                    variant="secondary"
                    onClick={selected.deletedAt ? restore : remove}
                  >
                    {selected.deletedAt ? '復元を確認する' : '削除を確認する'}
                  </Button>
                </>
              ) : (
                <p className="user-empty">
                  「利用者一覧を開く」から対象のユーザを選んでください。
                </p>
              )}
              <div className="users-cheer">
                <LocalImage
                  filename="mascot.png"
                  alt="マスコット"
                  className="report-mascot"
                />
                <p>
                  いつも準備してくれてありがとう！みんなが学べるように支えていこう。
                </p>
              </div>
            </section>
          </div>
        </fieldset>
        <Dialog
          ref={listDialog}
          className="user-picker-dialog user-panel"
          aria-labelledby="user-picker-title"
        >
          <DialogHeader
            titleId="user-picker-title"
            title="ユーザを選ぶ"
            closeLabel="利用者一覧を閉じる"
            onClose={() => listDialog.current?.close()}
          />
          <p className="chart-footnote">
            氏名・メールや条件で絞り込み、編集するユーザを選んでください。
          </p>
          <Button
            type="button"
            className="mypage-back"
            variant="secondary"
            disabled={loading || busy || !live}
            onClick={() => {
              setLoading(true);
              setReload((value) => value + 1);
            }}
          >
            一覧を更新
          </Button>
          {notice && (
            <p role="status" className="users-notice">
              {notice}
            </p>
          )}
          {loading && <p role="status">一覧を更新しています…</p>}
          {loadError && <p role="alert">{loadError}</p>}
          <fieldset disabled={locked} className="user-operation-lock">
            <div className="users-list-heading">
              <h2>{deletedOnly ? '削除済みの利用者' : '利用者一覧'}</h2>
              <small aria-live="polite">
                {pageStart}-{pageEnd} / {filteredUsers.length}人
              </small>
            </div>
            <div
              className="users-view-tabs"
              role="group"
              aria-label="ユーザの表示対象"
            >
              <button
                type="button"
                aria-pressed={!deletedOnly}
                onClick={() => changeList(false)}
              >
                利用中 <span>{activeUserCount}</span>
              </button>
              <button
                type="button"
                aria-pressed={deletedOnly}
                onClick={() => changeList(true)}
              >
                削除済み <span>{deletedUserCount}</span>
              </button>
            </div>
            <div className="user-picker-filter-row">
              <div className="users-list-filters">
                <label className="user-filter-name">
                  <span>氏名・メール</span>
                  <SearchInput
                    value={query}
                    onChange={(event) => {
                      setQuery(event.target.value);
                      setListPage(1);
                    }}
                    aria-label="メールアドレス・氏名で検索"
                    placeholder="氏名・メールで検索"
                  />
                </label>
                <label>
                  <span>権限</span>
                  <Select
                    label="権限"
                    aria-label="権限"
                    value={role}
                    onValueChange={(val) => {
                      setRole(val as UserRole | 'all');
                      setListPage(1);
                    }}
                  >
                    <option value="all">すべて</option>
                    <option value="learner">学習者</option>
                    <option value="admin">管理者</option>
                  </Select>
                </label>
              </div>
              <div className="user-picker-extra-filters">
                <label>
                  <span>学習状況</span>
                  <Select
                    label="学習状況"
                    aria-label="学習状況"
                    value={studying}
                    onValueChange={(val) => {
                      setStudying(val as typeof studying);
                      setListPage(1);
                    }}
                  >
                    <option value="all">すべて</option>
                    <option value="yes">学習中</option>
                    <option value="no">学習中ではない</option>
                  </Select>
                </label>
                <label>
                  <span>受ける級</span>
                  <Select
                    label="受ける級"
                    aria-label="級で絞り込む"
                    value={grade}
                    onValueChange={(val) => {
                      setGrade(val as typeof grade);
                      setListPage(1);
                    }}
                  >
                    <option value="all">すべての級</option>
                    <option value="1">1級（両方を含む）</option>
                    <option value="2">2級（両方を含む）</option>
                    <option value="both">1級・2級の両方のみ</option>
                    <option value="unset">未選択</option>
                  </Select>
                </label>
              </div>
            </div>
            <div className="user-picker-sort-row">
              {(['並び替え', 'その次の並び替え'] as const).map(
                (label, index) => (
                  <label key={label}>
                    <span>{label}</span>
                    <Select
                      label={label}
                      aria-label={label}
                      value={sortKeys[index]}
                      onValueChange={(val) => {
                        setSortKeys((keys) =>
                          index === 0
                            ? [val as UserSortKey, keys[1]]
                            : [keys[0], val as UserSortKey],
                        );
                        setListPage(1);
                      }}
                    >
                      {index === 1 && <option value="none">なし</option>}
                      {userSortOptions.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  </label>
                ),
              )}
            </div>
            <p className="user-list-order-note">
              行を押すと選び、もう一度押す（ダブルクリック）か下の「選んだユーザの編集・削除へ」で進みます。
            </p>
            <p className="chart-footnote">
              ログイン状態は一覧取得時点の有効なセッションの有無です。画面の操作中を示すものではありません。最新の状態は「一覧を更新」で確認できます。
            </p>
            <section
              className="user-bulk-study"
              aria-label="学習状況・受験級の一括変更"
            >
              <strong aria-live="polite">
                一括変更の選択：{bulkUsers.length}人
              </strong>
              <p className="chart-footnote">
                チェックした学習者の学習状況・受ける級をまとめて変更します。ページ・絞り込みを変えても選択を保持します。表示範囲外の選択：
                {hiddenSelectedCount}人
              </p>
              <div className="user-bulk-actions">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!pageSelectable.length}
                  onClick={() => {
                    const pageIds = new Set(
                      pageSelectable.map((user) => user.id),
                    );
                    setCheckedIds((previous) =>
                      allPageChecked
                        ? previous.filter((id) => !pageIds.has(id))
                        : [...new Set([...previous, ...pageIds])],
                    );
                    setBulkFailures([]);
                  }}
                >
                  {allPageChecked
                    ? 'このページの選択を外す'
                    : 'このページの学習者を選択'}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!checkedIds.length}
                  onClick={() => {
                    setCheckedIds([]);
                    setBulkFailures([]);
                  }}
                >
                  選択をすべて解除
                </Button>
                <Button
                  type="button"
                  className="dialog-primary"
                  variant="primary"
                  disabled={!bulkUsers.length}
                  onClick={() => void changeBulkStudy(true)}
                >
                  まとめて学習中にする
                </Button>
                <Button
                  type="button"
                  className="mypage-back"
                  variant="secondary"
                  disabled={!bulkUsers.length}
                  onClick={() => void changeBulkStudy(false)}
                >
                  まとめて学習中から外す
                </Button>
              </div>
              <div className="user-bulk-grade">
                <label>
                  <span>一括で設定する級</span>
                  <Select
                    label="一括で設定する級"
                    aria-label="一括で設定する級"
                    value={bulkGrade}
                    onValueChange={(val) =>
                      setBulkGrade(val as typeof bulkGrade)
                    }
                  >
                    <option value="1">1級</option>
                    <option value="2">2級</option>
                    <option value="both">1級・2級の両方</option>
                    <option value="">未選択</option>
                  </Select>
                </label>
                <Button
                  type="button"
                  className="dialog-primary"
                  variant="primary"
                  disabled={
                    !bulkUsers.length ||
                    bulkUsers.some((user) => user.targetGrade === undefined)
                  }
                  onClick={() => void changeBulkGrade()}
                >
                  選択した人の級を変更
                </Button>
              </div>
              {bulkUsers.some((user) => user.targetGrade === undefined) && (
                <p className="chart-footnote">
                  級が未取得の人が含まれています。一覧を更新してから級を変更してください。
                </p>
              )}
              {!!bulkUsers.length && (
                <details>
                  <summary>選択した{bulkUsers.length}人を確認</summary>
                  <ul>
                    {bulkUsers.map((user) => (
                      <li key={user.id}>
                        {user.name}（{user.loginId}）
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {!!bulkFailures.length && (
                <div role="alert">
                  <p>更新できなかった人</p>
                  <ul>
                    {bulkFailures.map((failure) => (
                      <li key={failure.id}>
                        {failure.name}：{failure.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
            <ul className="users-list">
              {shown.map((user) => (
                <li
                  key={user.id}
                  className={`user-list-card ${selectedId === user.id ? 'is-selected' : ''}`}
                >
                  <label className="user-bulk-checkbox">
                    <input
                      type="checkbox"
                      aria-label={`${user.name}を一括変更の対象に選択`}
                      checked={
                        canSelectStudyUser(user, live) &&
                        checkedIds.includes(user.id)
                      }
                      disabled={!canSelectStudyUser(user, live)}
                      onChange={(event) =>
                        checkUser(user.id, event.target.checked)
                      }
                    />
                    <span>一括変更</span>
                  </label>
                  <button
                    className="user-list-select"
                    type="button"
                    aria-pressed={selectedId === user.id}
                    aria-label={`${user.name}、${user.loginId}、${roleLabel(user.role)}${user.role === 'learner' ? `、受ける級：${targetGradeLabel(user.targetGrade)}、学習状況：${studyingLabel(user.isStudying)}` : ''}${user.id === currentUser?.id ? '、自分' : ''}${user.lockedAt && !user.deletedAt ? '、ロック中' : ''}${user.deletedAt ? `、削除日時 ${formatDeletedAt(user.deletedAt)}` : ''}`}
                    onClick={() => choose(user.id)}
                  >
                    <span className="user-list-identity">
                      <strong>{user.name}</strong>
                      <span title={user.loginId}>{user.loginId}</span>
                    </span>
                    <span className="user-list-badges" aria-hidden="true">
                      {user.id === currentUser?.id && (
                        <small className="user-current-badge">自分</small>
                      )}
                      {user.lockedAt && !user.deletedAt && (
                        <small className="user-lock-badge">ロック中</small>
                      )}
                      <small
                        className={`user-role-badge user-role-${user.role}`}
                      >
                        {roleLabel(user.role)}
                      </small>
                    </span>
                    <span
                      className={`user-session-badge ${user.hasActiveSession ? 'is-active' : ''}`}
                    >
                      {user.hasActiveSession === undefined
                        ? 'ログイン状態：未取得'
                        : user.hasActiveSession
                          ? 'ログイン状態あり'
                          : 'ログイン状態なし'}
                    </span>
                    {user.role === 'learner' && user.deletedAt && (
                      <span className="user-list-study" aria-hidden="true">
                        <span
                          className={`user-grade-badge user-grade-${user.targetGrade ?? 'unset'}`}
                        >
                          受ける級：{targetGradeLabel(user.targetGrade)}
                        </span>
                      </span>
                    )}
                    {user.deletedAt && (
                      <small
                        className={`user-deleted-state${canRestoreUser(user) ? '' : ' is-expired'}`}
                      >
                        削除：{formatDeletedAt(user.deletedAt)}
                        {!canRestoreUser(user) && '・復元期間超過'}
                      </small>
                    )}
                  </button>
                  {live && user.deletedAt && (
                    <PermanentDeleteButton
                      kind="users"
                      recordId={user.id}
                      disabled={busy}
                      onDeleted={() => {
                        setUsers((current) =>
                          current.filter((row) => row.id !== user.id),
                        );
                        if (selected?.id === user.id) resetSelection();
                        setNotice(`${user.name}さんを完全削除しました。`);
                      }}
                    />
                  )}
                  {user.role === 'learner' && !user.deletedAt && (
                    <label
                      className="user-grade-control"
                      htmlFor={`user-grade-${user.id}`}
                    >
                      <span>受ける級</span>
                      <select
                        id={`user-grade-${user.id}`}
                        aria-label={`${user.name}の受ける級`}
                        className={`user-grade-badge user-grade-${user.targetGrade ?? 'unset'}`}
                        value={
                          user.targetGrade === undefined
                            ? 'unknown'
                            : (user.targetGrade ?? '')
                        }
                        disabled={
                          locked ||
                          user.targetGrade === undefined ||
                          (live && user.version === undefined)
                        }
                        onChange={(event) =>
                          void changeTargetGrade(
                            user,
                            (event.target.value ||
                              null) as PreviewUser['targetGrade'],
                          )
                        }
                      >
                        {user.targetGrade === undefined && (
                          <option value="unknown" disabled>
                            未取得
                          </option>
                        )}
                        <option value="">未選択</option>
                        <option value="1">1級</option>
                        <option value="2">2級</option>
                        <option value="both">1級・2級の両方</option>
                      </select>
                    </label>
                  )}
                  {user.role === 'learner' && (
                    <div className="user-study-control">
                      <span
                        className={`user-study-badge ${user.isStudying === true ? 'is-studying' : 'is-idle'}`}
                      >
                        <span aria-hidden="true">
                          {user.isStudying === true ? '●' : '○'}{' '}
                        </span>
                        {studyingLabel(user.isStudying)}
                      </span>
                      {!user.deletedAt && (
                        <button
                          type="button"
                          className="user-study-toggle"
                          aria-label={`${user.name}を${user.isStudying ? '学習中から外す' : '学習中にする'}`}
                          disabled={
                            locked ||
                            user.isStudying === undefined ||
                            (live && user.version === undefined)
                          }
                          onClick={() => void toggleStudying(user)}
                        >
                          {busy
                            ? '処理中…'
                            : user.isStudying
                              ? '学習中を外す'
                              : '学習中にする'}
                        </button>
                      )}
                    </div>
                  )}
                </li>
              ))}
              {shown.length === 0 && (
                <li className="user-list-empty">
                  条件に合うユーザはいません。
                </li>
              )}
            </ul>
            {pageCount > 1 && (
              <nav
                className="user-list-pagination"
                aria-label="利用者一覧のページ切り替え"
              >
                <Button
                  type="button"
                  variant="secondary"
                  disabled={currentPage === 1}
                  onClick={() => changePage(currentPage - 1)}
                >
                  前へ
                </Button>
                <span aria-current="page">
                  {currentPage} / {pageCount}
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={currentPage === pageCount}
                  onClick={() => changePage(currentPage + 1)}
                >
                  次へ
                </Button>
              </nav>
            )}
          </fieldset>
          <div className="user-picker-footer">
            <span aria-live="polite">
              {selected ? `選択中：${selected.name}` : 'ユーザを選んでください'}
            </span>
            <Button
              type="button"
              variant="primary"
              disabled={!selected}
              onClick={() => listDialog.current?.close()}
            >
              選んだユーザの編集・削除へ
            </Button>
          </div>
        </Dialog>
        <p className="chart-footnote">
          {!live && (
            <>
              登録・編集・削除は画面内だけの一時反映です。パスワードの設定も入力確認のみです。再読み込み・画面移動で元のサンプルに戻ります。
            </>
          )}
        </p>
      </main>
    </div>
  );
}
