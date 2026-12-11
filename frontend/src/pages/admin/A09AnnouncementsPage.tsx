import PermanentDeleteButton from '../../components/PermanentDeleteButton';
import {
  AutoTextarea,
  Button,
  Dialog,
  DialogHeader,
  Field,
  Input,
  Message,
  Select,
  Tabs,
} from '../../components/ui';
import NoticeDateTimeField from '../../components/NoticeDateTimeField';
import { useEffect, useRef, useState } from 'react';
import {
  createAnnouncement,
  deleteAnnouncement,
  getAnnouncements,
  getReviewerOptions,
  restoreAnnouncement,
  updateAnnouncement,
  type Announcement,
  type AnnouncementDraft,
  type AnnouncementQuestionSelection,
  type NoticeReviewerAssignment,
  type ReviewerOptions,
} from '../../api/announcements';
import type { ReviewerAssignments } from '../../api/mockExams';
import AnnouncementLearningProgress from '../../components/AnnouncementLearningProgress';
import NoticeReviewersDialog from './NoticeReviewersDialog';
import LearnerHeader from '../../components/LearnerHeader';
import LocalImage from '../../components/LocalImage';
import FloatingNotice from '../../components/FloatingNotice';
import QuestionLinkPicker from '../../components/QuestionLinkPicker';
import { linkedQuestionLabel } from '../../components/announcementLinks';
import { useAnnouncementRefresh } from '../../components/useAnnouncementRefresh';
import { usePreviewAccess } from '../../components/PreviewAccessContext';
import { useHistoryLeave } from '../../navigation/usePageRoute';
import {
  formatNoticeDate,
  noticePeriod,
  toJstInput,
} from '../../utils/announcementPeriod';
import '../../styles/announcements.css';
import '../../styles/notice-actions.css';
import '../../styles/announcement-management.css';

const statusLabels = {
  scheduled: '予約中',
  published: '公開中',
  expired: '終了',
  deleted: '削除済み',
};

function editableNotice(item: Announcement): AnnouncementDraft {
  return {
    reviewer_assignments: item.reviewer_assignments,
    title: item.title,
    content: item.content,
    target_audience: item.target_audience,
    question_ids: item.question_ids,
    question_selections: item.question_selections ?? [],
    first_exam_question_ids: item.first_exam_question_ids ?? [],
    mock_exam_ids:
      item.mock_exam_ids ?? (item.mock_exam_id ? [item.mock_exam_id] : []),
    starts_at: item.starts_at,
    expires_at: item.expires_at,
  };
}

function optionsToReviewerAssignments(
  options: ReviewerOptions,
  currentAssignments: NoticeReviewerAssignment[] | null,
): ReviewerAssignments {
  const currentMap = new Map(
    (currentAssignments ?? []).map((a) => [
      a.examinee_user_id,
      a.reviewer_user_id,
    ]),
  );
  const candidateMap = new Map(options.candidates.map((c) => [c.user_id, c]));
  const defaultAdmin =
    options.candidates.find((c) => c.role === 'admin') ?? null;
  return {
    mock_exam_id: 0,
    title: 'お知らせの記述問題',
    announcement_id: 0,
    notice_version: 1,
    notice_title: '',
    is_published: false,
    grading_mode: 'peer',
    updated_at: new Date().toISOString(),
    default_reviewer: defaultAdmin,
    candidates: options.candidates,
    examinees: options.examinees.map((e) => {
      const revId = currentMap.get(e.user_id);
      const rev = revId ? candidateMap.get(revId) : null;
      return {
        ...e,
        reviewer: rev ?? null,
        answer_count: 0,
        pending_count: 0,
      };
    }),
    is_notice_scoped: true,
  };
}
export default function A09AnnouncementsPage(props: {
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
}) {
  const { onAdmin } = usePreviewAccess();
  const [title, setTitle] = useState(''),
    [content, setContent] = useState('');
  const [audience, setAudience] = useState<'learners' | 'all'>('learners');
  const [mockExamIds, setMockExamIds] = useState<number[]>([]);
  const [ids, setIds] = useState<number[]>([]);
  const [firstExamIds, setFirstExamIds] = useState<number[]>([]);
  const [selections, setSelections] = useState<AnnouncementQuestionSelection[]>(
    [],
  );
  const [starts, setStarts] = useState(''),
    [expires, setExpires] = useState('');
  const [items, setItems] = useState<Announcement[] | null>(null);
  const [page, setPage] = useState(1),
    [more, setMore] = useState(false),
    [reload, setReload] = useState(0);
  // 表示終了は、表示終了の日時から1日たったお知らせ（APIで分ける）
  const [view, setView] = useState<'published' | 'ended' | 'deleted'>(
      'published',
    ),
    [loadError, setLoadError] = useState('');
  const deleted = view === 'deleted';
  const [formError, setFormError] = useState(''),
    [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<Announcement | null>(null);
  const [reviewScope, setReviewScope] = useState<{
    noticeId: number;
    examId?: number;
  } | null>(null);
  const [reviewerAssignments, setReviewerAssignments] = useState<
    NoticeReviewerAssignment[] | null
  >(null);
  const [newReviewData, setNewReviewData] =
    useState<ReviewerAssignments | null>(null);
  const [showNewReviewDialog, setShowNewReviewDialog] = useState(false);
  const [reviewDirty, setReviewDirty] = useState(false);
  const reviewBusy = useRef(false);
  const [editDraft, setEditDraft] = useState<AnnouncementDraft | null>(null);
  const [periodStarts, setPeriodStarts] = useState(''),
    [periodExpires, setPeriodExpires] = useState(''),
    [periodError, setPeriodError] = useState('');
  const operation = useRef(false),
    mounted = useRef(false),
    periodDialog = useRef<HTMLDialogElement>(null);
  useAnnouncementRefresh(() => {
    if (!operation.current) setReload((n) => n + 1);
  });
  const formDirty = Boolean(
    title ||
    content ||
    ids.length ||
    firstExamIds.length ||
    mockExamIds.length ||
    starts ||
    expires ||
    audience !== 'learners' ||
    Boolean(reviewerAssignments?.length),
  );
  const periodDirty = Boolean(
    editing &&
    (JSON.stringify(editDraft) !== JSON.stringify(editableNotice(editing)) ||
      periodStarts !== toJstInput(editing.starts_at) ||
      periodExpires !== toJstInput(editing.expires_at)),
  );
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  function leave(proceed: () => void) {
    if (operation.current || reviewBusy.current) return;
    if (
      !(formDirty || periodDirty || reviewDirty) ||
      window.confirm('入力中のお知らせの変更を破棄して移動しますか？')
    ) {
      periodDialog.current?.close();
      proceed();
    }
  }
  useHistoryLeave(leave);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (
        formDirty ||
        periodDirty ||
        reviewDirty ||
        operation.current ||
        reviewBusy.current
      )
        e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [formDirty, periodDirty, reviewDirty]);
  useEffect(() => {
    let active = true;
    getAnnouncements(
      true,
      page,
      view === 'deleted',
      false,
      'all',
      view === 'deleted' ? undefined : view === 'ended',
    )
      .then((data) => {
        if (active) {
          setItems(data.items);
          setMore(data.has_more);
          setLoadError('');
        }
      })
      .catch(() => {
        if (active) setLoadError('お知らせ一覧を取得できませんでした。');
      });
    return () => {
      active = false;
    };
  }, [page, reload, view]);
  function refresh(next = page) {
    setItems(null);
    setLoadError('');
    setActionError('');
    setPage(next);
    setReload((n) => n + 1);
  }
  async function perform(
    action: () => Promise<void>,
    onError: (message: string) => void,
  ) {
    if (operation.current) return;
    operation.current = true;
    setBusy(true);
    try {
      await action();
    } catch (e) {
      if (mounted.current)
        onError(e instanceof Error ? e.message : '処理に失敗しました。');
    } finally {
      operation.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  function clearForm() {
    setTitle('');
    setContent('');
    setAudience('learners');
    setIds([]);
    setSelections([]);
    setReviewerAssignments(null);
    setFirstExamIds([]);
    setMockExamIds([]);
    setStarts('');
    setExpires('');
    setFormError('');
  }

  async function openNewReviewers() {
    try {
      setBusy(true);
      const opts = await getReviewerOptions({
        question_ids: ids,
        mock_exam_ids: mockExamIds,
        question_selections: selections,
        target_audience: audience,
      });
      if (!opts.available) {
        setFormError(
          '選択した問題・模擬試験には、採点ペアを設定できる記述問題が含まれていません。',
        );
        return;
      }
      setFormError('');
      const data = optionsToReviewerAssignments(opts, reviewerAssignments);
      setNewReviewData(data);
      setShowNewReviewDialog(true);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : '採点ペアの対象を取得できませんでした。',
      );
    } finally {
      setBusy(false);
    }
  }
  function openPeriod(item: Announcement) {
    setEditing(item);
    setEditDraft(editableNotice(item));
    setPeriodStarts(toJstInput(item.starts_at));
    setPeriodExpires(toJstInput(item.expires_at));
    setPeriodError('');
    periodDialog.current?.showModal();
  }
  function closePeriod() {
    if (operation.current) return;
    if (
      !periodDirty ||
      window.confirm('お知らせの未保存の変更を破棄しますか？')
    )
      periodDialog.current?.close();
  }
  return (
    <div className="home-page">
      <LearnerHeader
        activePage="admin"
        onHome={() => leave(props.onHome)}
        onMyPage={() => leave(props.onMyPage)}
        onExit={() => leave(props.onExit)}
        onAdminNavigate={() => leave(onAdmin)}
      />
      <main className="home-content notice-management">
        <div className="admin-title-row">
          <div>
            <p className="home-eyebrow">みんなに届ける、今日のひとこと。</p>
            <h1 data-page-title tabIndex={-1}>
              お知らせ管理
            </h1>
            <p>メッセージ・表示期間・リンクする問題をまとめて管理できます。</p>
          </div>
          <Button type="button" onClick={() => leave(onAdmin)}>
            ← 管理者メニューへ
          </Button>
        </div>
        <FloatingNotice message={notice} onDismiss={() => setNotice('')} />
        <div className="notice-management-grid">
          <section
            className="quiz-card notice-compose"
            aria-labelledby="notice-compose-title"
          >
            <h2 id="notice-compose-title">新しいお知らせ</h2>
            <p className="chart-footnote">
              表示開始を指定すると予約できます。日時は日本時間です。
            </p>
            <form
              className="notice-form"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                setFormError('');
                if (!title.trim()) {
                  setFormError('件名を入力してください。');
                  return;
                }
                if (!content.trim()) {
                  setFormError('本文を入力してください。');
                  return;
                }
                let period;
                try {
                  period = noticePeriod(starts, expires, true);
                } catch (e) {
                  setFormError((e as Error).message);
                  return;
                }
                void perform(async () => {
                  const result = await createAnnouncement({
                    reviewer_assignments:
                      ids.length || mockExamIds.length
                        ? reviewerAssignments
                        : null,
                    title,
                    content,
                    target_audience: audience,
                    question_ids: ids,
                    question_selections: selections,
                    ...(firstExamIds.length
                      ? { first_exam_question_ids: firstExamIds }
                      : {}),
                    ...(mockExamIds.length
                      ? { mock_exam_ids: mockExamIds }
                      : {}),
                    ...period,
                  });
                  if (!mounted.current) return;
                  clearForm();
                  setView('published');
                  setNotice(
                    result.status === 'scheduled'
                      ? 'お知らせを予約しました。'
                      : 'お知らせを登録しました。',
                  );
                  refresh(1);
                }, setFormError);
              }}
            >
              <fieldset disabled={busy} className="notice-form-fields">
                <legend className="visually-hidden">
                  お知らせの内容と表示期間
                </legend>
                <Field as="div" className="dialog-field">
                  <label htmlFor="notice-title">件名</label>
                  <Input
                    id="notice-title"
                    required
                    maxLength={200}
                    placeholder="例：今週の学習について"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </Field>
                <Field as="div" className="dialog-field">
                  <label htmlFor="notice-content">本文</label>
                  <AutoTextarea
                    id="notice-content"
                    required
                    maxLength={5000}
                    rows={6}
                    placeholder="伝えたいメッセージを入力してください"
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                  />
                </Field>
                <Field as="div" className="dialog-field">
                  <span>届ける相手</span>
                  <Select
                    disabled={busy}
                    label="届ける相手"

                    value={audience}
                    onValueChange={(value) =>
                      setAudience(value as 'learners' | 'all')
                    }
                  >
                    <option value="learners">学習中</option>
                    <option value="all">ユーザ全員</option>
                  </Select>
                </Field>
                <div className="notice-period-fields">
                  <Field as="div" className="dialog-field">
                    <label id="notice-starts-label" htmlFor="notice-starts">
                      表示開始の日付・時刻（日本時間・任意）
                    </label>
                    <NoticeDateTimeField
                      id="notice-starts"
                      value={starts}
                      onChange={setStarts}
                    />
                    <small>
                      日付と時刻を入力してください（例：2026/10/29
                      09:00）。空欄なら今すぐ公開
                    </small>
                  </Field>
                  <Field as="div" className="dialog-field">
                    <label id="notice-expires-label" htmlFor="notice-expires">
                      表示終了の日付・時刻（日本時間・任意）
                    </label>
                    <NoticeDateTimeField
                      id="notice-expires"
                      value={expires}
                      onChange={setExpires}
                    />
                    <small>
                      日付と時刻を入力してください。空欄なら終了期限なし
                    </small>
                  </Field>
                </div>
                <QuestionLinkPicker
                  selected={ids}
                  onChange={(next) => {
                    setIds(next);
                    setSelections((current) =>
                      current.filter((s) => next.includes(s.question_id)),
                    );
                  }}
                  questionSelections={selections}
                  onQuestionSelectionsChange={setSelections}
                  firstExamSelected={firstExamIds}
                  onFirstExamChange={setFirstExamIds}
                  mockExamIds={mockExamIds}
                  onMockChange={setMockExamIds}
                />
                {(ids.length > 0 ||
                  firstExamIds.length > 0 ||
                  mockExamIds.length > 0) && (
                  <div
                    className="notice-pair-button-row"
                    style={{
                      marginTop: '0.75rem',
                      marginBottom: '0.5rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.75rem',
                    }}
                  >
                    <Button
                      type="button"
                      disabled={busy}
                      onClick={openNewReviewers}
                    >
                      採点ペアを設定
                    </Button>
                    {reviewerAssignments && reviewerAssignments.length > 0 && (
                      <span
                        style={{
                          fontSize: '0.9rem',
                          color: 'var(--color-primary, #0066cc)',
                          fontWeight: 'bold',
                        }}
                      >
                        ✓ 採点ペア設定済み（{reviewerAssignments.length}組）
                      </span>
                    )}
                  </div>
                )}
                {formError && <Message tone="error">{formError}</Message>}
                <div className="notice-form-actions">
                  <Button
                    variant="primary"
                    type="submit"
                    className="notice-button-primary"
                  >
                    {busy
                      ? '保存中…'
                      : starts
                        ? 'お知らせを登録・予約する'
                        : 'お知らせを登録する'}
                  </Button>
                  <Button
                    type="button"
                    disabled={!formDirty}
                    onClick={() => {
                      if (
                        !formDirty ||
                        window.confirm('入力中のお知らせを取り消しますか？')
                      )
                        clearForm();
                    }}
                  >
                    入力を取り消す
                  </Button>
                </div>
              </fieldset>
            </form>
            <div className="notice-management-cheer">
              <LocalImage
                filename="mascot.png"
                alt="マスコット"
                className="notice-management-mascot"
              />
              <p>
                <strong>お知らせの管理ありがとう！</strong>
                <br />
                届けたいメッセージを準備して、みんなの学びを応援しよう。
              </p>
            </div>
          </section>
          <section
            className="quiz-card notice-registered"
            aria-labelledby="notice-registered-title"
          >
            <div className="notice-list-heading">
              <h2 id="notice-registered-title">お知らせ一覧</h2>
              <Button type="button" disabled={busy} onClick={() => refresh()}>
                一覧を更新
              </Button>
            </div>
            <Tabs
              className="notice-list-switch"
              label="表示するお知らせ"
              idPrefix="notice-view"
              items={[
                { value: 'published', label: '公開中' },
                { value: 'ended', label: '表示終了' },
                { value: 'deleted', label: '削除済み' },
              ]}
              value={view}
              disabled={busy}
              onChange={(value) => {
                setView(value);
                setActionError('');
                refresh(1);
              }}
            />
            <p className="chart-footnote">
              {view === 'deleted'
                ? '削除済みのお知らせを復元できます。元の表示期間・チェック・学習結果は保持されます。'
                : view === 'ended'
                  ? '表示終了の日時から1日たったお知らせです。表示期間を延ばすと公開中に戻ります。'
                  : '予約中・公開中のお知らせと、表示終了から1日たっていないお知らせを確認できます。文章のみのお知らせは、管理者が確認人数を確認できます。'}
            </p>
            {actionError && <Message tone="error">{actionError}</Message>}
            {loadError ? (
              <p role="alert">
                {loadError}
                <Button type="button" onClick={() => refresh()}>
                  再読み込み
                </Button>
              </p>
            ) : !items ? (
              <p role="status">お知らせを読み込んでいます…</p>
            ) : items.length === 0 ? (
              <p>
                {view === 'deleted'
                  ? '削除済みのお知らせはありません。'
                  : view === 'ended'
                    ? '表示終了のお知らせはありません。'
                    : 'お知らせはありません。入力欄から登録してください。'}
              </p>
            ) : (
              <div className="notice-card-list">
                {items.map((item) => (
                  <article className="notice-card" key={item.announcement_id}>
                    <div className="notice-card-heading">
                      <h3>{item.title}</h3>
                      <span className={`notice-status is-${item.status}`}>
                        {statusLabels[item.status]}
                      </span>
                    </div>
                    <p className="notice-content notice-card-preview">
                      {item.content.length > 140
                        ? item.content.slice(0, 140) + '…'
                        : item.content}
                    </p>
                    {item.content.length > 140 && (
                      <details className="notice-card-full">
                        <summary>本文をすべて見る</summary>
                        <p className="notice-content">{item.content}</p>
                      </details>
                    )}
                    <div className="notice-card-meta">
                      <span>
                        {item.target_audience === 'learners'
                          ? '学習中'
                          : 'ユーザ全員'}
                      </span>
                      <span>
                        {item.mock_exam_id
                          ? `模擬試験：${item.mock_exams?.map((exam) => exam.title).join('、') ?? item.mock_exam_title}`
                          : item.first_exam_question_ids?.length
                            ? `リンク ${item.first_exam_question_ids.length}問（1次）`
                            : `リンク ${linkedQuestionLabel(item)}（2次）`}
                      </span>
                    </div>
                    {item.confirmation_counts && item.published_at && (
                      <p className="notice-confirmation-count" role="status">
                        確認済み {item.confirmation_counts.checked_count}人 ／{' '}
                        {item.confirmation_counts.target_count}人
                        <small>（現在の配信対象の学習者）</small>
                      </p>
                    )}
                    <dl className="notice-card-period">
                      <div>
                        <dt>表示開始</dt>
                        <dd>
                          {item.starts_at
                            ? formatNoticeDate(item.starts_at)
                            : '指定なし（すぐに公開）'}
                        </dd>
                      </div>
                      <div>
                        <dt>表示終了</dt>
                        <dd>{formatNoticeDate(item.expires_at)}</dd>
                      </div>
                      {item.deleted_at && (
                        <div>
                          <dt>削除日時</dt>
                          <dd>{formatNoticeDate(item.deleted_at)}</dd>
                        </div>
                      )}
                    </dl>
                    {(item.question_ids.length > 0 ||
                      (item.first_exam_question_ids?.length ?? 0) > 0) && (
                      <AnnouncementLearningProgress
                        noticeId={item.announcement_id}
                      />
                    )}
                    <div className="notice-card-actions">
                      {deleted ? (
                        <>
                          <PermanentDeleteButton
                            kind="announcements"
                            recordId={item.announcement_id}
                            disabled={busy}
                            onDeleted={() => {
                              setNotice('お知らせを完全削除しました。');
                              refresh(
                                items.length === 1 && page > 1
                                  ? page - 1
                                  : page,
                              );
                            }}
                          />
                          <Button
                            variant="primary"
                            type="button"
                            className="notice-button-primary"
                            disabled={busy}
                            aria-label={`${item.title}を復元`}
                            onClick={() => {
                              setActionError('');
                              void perform(async () => {
                                await restoreAnnouncement(
                                  item.announcement_id,
                                  item.version,
                                );
                                if (mounted.current) {
                                  setNotice(
                                    'お知らせを復元しました。表示は元の期間に従います。',
                                  );
                                  refresh(
                                    items.length === 1 && page > 1
                                      ? page - 1
                                      : page,
                                  );
                                }
                              }, setActionError);
                            }}
                          >
                            復元する
                          </Button>
                        </>
                      ) : (
                        <>
                          {item.mock_exams?.length ? (
                            // お知らせの編集と採点ペアの設定を 1 つのメニューにまとめる
                            <details
                              className="notice-card-menu"
                              data-notice-menu={item.announcement_id}
                            >
                              <summary
                                aria-label={`${item.title}の編集メニュー`}
                              >
                                編集 ▾
                              </summary>
                              <div className="notice-card-menu-items">
                                <Button
                                  type="button"
                                  disabled={busy}
                                  aria-label={`${item.title}を編集`}
                                  onClick={(event) => {
                                    event.currentTarget
                                      .closest('details')
                                      ?.removeAttribute('open');
                                    openPeriod(item);
                                  }}
                                >
                                  お知らせを編集
                                </Button>
                                {item.mock_exams?.map((exam) => (
                                  <Button
                                    key={exam.mock_exam_id}
                                    data-notice-reviewers={`${item.announcement_id}:${exam.mock_exam_id}`}
                                    type="button"
                                    disabled={busy}
                                    onClick={(event) => {
                                      event.currentTarget
                                        .closest('details')
                                        ?.removeAttribute('open');
                                      setReviewScope({
                                        noticeId: item.announcement_id,
                                        examId: exam.mock_exam_id,
                                      });
                                    }}
                                  >
                                    {exam.title}の採点ペアを設定
                                  </Button>
                                ))}
                                {!item.mock_exams?.length &&
                                  item.pairing_available && (
                                    <Button
                                      type="button"
                                      disabled={busy}
                                      data-notice-reviewers={`${item.announcement_id}:questions`}
                                      onClick={(event) => {
                                        event.currentTarget
                                          .closest('details')
                                          ?.removeAttribute('open');
                                        setReviewScope({
                                          noticeId: item.announcement_id,
                                        });
                                      }}
                                    >
                                      短文記述の採点ペアを設定
                                    </Button>
                                  )}
                              </div>
                            </details>
                          ) : (
                            <Button
                              type="button"
                              disabled={busy}
                              aria-label={`${item.title}を編集`}
                              onClick={() => openPeriod(item)}
                            >
                              お知らせを編集
                            </Button>
                          )}
                          <Button
                            type="button"
                            className="notice-button-danger"
                            disabled={busy}
                            aria-label={`${item.title}を削除`}
                            onClick={() => {
                              if (
                                !window.confirm(
                                  `「${item.title}」を削除済みに移動しますか？後から復元できます。`,
                                )
                              )
                                return;
                              setActionError('');
                              void perform(async () => {
                                await deleteAnnouncement(
                                  item.announcement_id,
                                  item.version,
                                );
                                if (mounted.current) {
                                  setNotice(
                                    '削除済みに移動しました。いつでも復元できます。',
                                  );
                                  refresh(
                                    items.length === 1 && page > 1
                                      ? page - 1
                                      : page,
                                  );
                                }
                              }, setActionError);
                            }}
                          >
                            削除する
                          </Button>
                        </>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
            <div className="notice-list-pages">
              <Button
                type="button"
                disabled={busy || page === 1 || items === null}
                onClick={() => refresh(page - 1)}
              >
                前のページ
              </Button>
              <span>{page}ページ</span>
              <Button
                type="button"
                disabled={busy || !more || items === null}
                onClick={() => refresh(page + 1)}
              >
                次のページ
              </Button>
            </div>
          </section>
        </div>
        {reviewScope && (
          <NoticeReviewersDialog
            noticeId={reviewScope.noticeId}
            examId={reviewScope.examId}
            onClose={() => {
              setReviewScope(null);
              // 採点ペアの設定はメニューの中なので、閉じたらメニューの見出しに戻す
              document
                .querySelector<HTMLElement>(
                  `[data-notice-menu="${reviewScope.noticeId}"] > summary`,
                )
                ?.focus();
            }}
            onDirty={setReviewDirty}
            onBusy={(value) => {
              reviewBusy.current = value;
            }}
            onSaved={() => refresh()}
          />
        )}
        {showNewReviewDialog && newReviewData && (
          <NoticeReviewersDialog
            initialData={newReviewData}
            onApply={(assignments) => {
              setReviewerAssignments(assignments);
              setShowNewReviewDialog(false);
            }}
            onClose={() => setShowNewReviewDialog(false)}
            onSaved={() => {}}
            onDirty={() => {}}
            onBusy={() => {}}
          />
        )}
        <Dialog
          ref={periodDialog}
          className="notice-period-dialog"
          aria-labelledby="notice-period-title"
          onClose={(e) => {
            if (e.target === e.currentTarget) setEditing(null);
          }}
          onCancel={(e) => {
            if (e.target !== e.currentTarget) return;
            if (
              operation.current ||
              (periodDirty &&
                !window.confirm('お知らせの未保存の変更を破棄しますか？'))
            )
              e.preventDefault();
          }}
        >
          <DialogHeader
            titleId="notice-period-title"
            title="お知らせを編集"
            closeLabel="閉じる"
            onClose={closePeriod}
          />
          <p>{editing?.title}</p>
          <p className="chart-footnote">
            日本時間で指定します。記録済みの配信対象者・完了履歴を保持し、正答率は各人の最新の完了記録から集計します。
            旧配信の未記録の対象者を後付けすることはありません。
          </p>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (!editing || !editDraft) return;
              setPeriodError('');
              if (!editDraft.title.trim()) {
                setPeriodError('件名を入力してください。');
                return;
              }
              if (!editDraft.content.trim()) {
                setPeriodError('本文を入力してください。');
                return;
              }
              let period;
              try {
                period = noticePeriod(periodStarts, periodExpires);
              } catch (reason) {
                setPeriodError((reason as Error).message);
                return;
              }
              void perform(async () => {
                await updateAnnouncement(editing.announcement_id, {
                  ...editDraft,
                  ...period,
                  version: editing.version,
                });
                if (mounted.current) {
                  periodDialog.current?.close();
                  setNotice('お知らせを変更しました。');
                  refresh();
                }
              }, setPeriodError);
            }}
          >
            <fieldset className="notice-form-fields" disabled={busy}>
              <legend className="visually-hidden">
                お知らせの内容と表示期間
              </legend>
              {editDraft && (
                <>
                  <Field as="div" className="dialog-field">
                    <label htmlFor="edit-notice-title">件名</label>
                    <Input
                      id="edit-notice-title"
                      required
                      maxLength={200}
                      value={editDraft.title}
                      onChange={(e) =>
                        setEditDraft(
                          (current) =>
                            current && { ...current, title: e.target.value },
                        )
                      }
                    />
                  </Field>
                  <Field as="div" className="dialog-field">
                    <label htmlFor="edit-notice-content">本文</label>
                    <AutoTextarea
                      id="edit-notice-content"
                      required
                      maxLength={5000}
                      value={editDraft.content}
                      onChange={(e) =>
                        setEditDraft(
                          (current) =>
                            current && { ...current, content: e.target.value },
                        )
                      }
                    />
                  </Field>
                  <Field as="div" className="dialog-field">
                    届ける相手
                    <Select
                      label="届ける相手"
                      value={editDraft.target_audience}
                      onValueChange={(value) =>
                        setEditDraft(
                          (current) =>
                            current && {
                              ...current,
                              target_audience: value as 'learners' | 'all',
                            },
                        )
                      }
                    >
                      <option value="learners">学習中</option>
                      <option value="all">ユーザ全員</option>
                    </Select>
                  </Field>
                  <QuestionLinkPicker
                    selected={editDraft.question_ids}
                    onChange={(ids) =>
                      setEditDraft(
                        (current) =>
                          current && {
                            ...current,
                            question_ids: ids,
                            question_selections:
                              current.question_selections?.filter((s) =>
                                ids.includes(s.question_id),
                              ),
                          },
                      )
                    }
                    questionSelections={editDraft.question_selections}
                    onQuestionSelectionsChange={(value) =>
                      setEditDraft(
                        (current) =>
                          current && { ...current, question_selections: value },
                      )
                    }
                    firstExamSelected={editDraft.first_exam_question_ids}
                    onFirstExamChange={(value) =>
                      setEditDraft(
                        (current) =>
                          current && {
                            ...current,
                            first_exam_question_ids: value,
                          },
                      )
                    }
                    mockExamIds={editDraft.mock_exam_ids}
                    onMockChange={(value) =>
                      setEditDraft(
                        (current) =>
                          current && { ...current, mock_exam_ids: value },
                      )
                    }
                  />
                  {(editDraft.question_ids.length > 0 ||
                    (editDraft.first_exam_question_ids?.length ?? 0) > 0 ||
                    (editDraft.mock_exam_ids?.length ?? 0) > 0) && (
                    <div
                      className="notice-pair-button-row"
                      style={{
                        marginTop: '0.75rem',
                        marginBottom: '0.5rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.75rem',
                      }}
                    >
                      <Button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (!editing) return;
                          periodDialog.current?.close();
                          if (editDraft.mock_exam_ids?.[0]) {
                            setReviewScope({
                              noticeId: editing.announcement_id,
                              examId: editDraft.mock_exam_ids[0],
                            });
                          } else {
                            setReviewScope({
                              noticeId: editing.announcement_id,
                            });
                          }
                        }}
                      >
                        採点ペアを設定
                      </Button>
                    </div>
                  )}
                </>
              )}
              <Field as="div" className="dialog-field">
                <label id="period-starts-label" htmlFor="period-starts">
                  表示開始の日付・時刻（日本時間）
                </label>
                <NoticeDateTimeField
                  id="period-starts"
                  value={periodStarts}
                  onChange={setPeriodStarts}
                />
              </Field>
              <Field as="div" className="dialog-field">
                <label id="period-expires-label" htmlFor="period-expires">
                  表示終了の日付・時刻（日本時間）
                </label>
                <NoticeDateTimeField
                  id="period-expires"
                  value={periodExpires}
                  onChange={setPeriodExpires}
                />
              </Field>
              {periodError && <Message tone="error">{periodError}</Message>}
              <div className="notice-form-actions">
                <Button
                  variant="primary"
                  type="submit"
                  className="notice-button-primary"
                  disabled={!periodDirty}
                >
                  {busy ? '保存中…' : 'お知らせを保存する'}
                </Button>
                <Button type="button" onClick={closePeriod}>
                  キャンセル
                </Button>
              </div>
            </fieldset>
          </form>
        </Dialog>
      </main>
    </div>
  );
}
