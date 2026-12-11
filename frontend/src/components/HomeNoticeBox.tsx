import { usePageRoute } from '../navigation/usePageRoute';
import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import {
  getAnnouncements,
  startAnnouncementPractice,
  type Announcement,
} from '../api/announcements';
import { useAnnouncementRefresh } from './useAnnouncementRefresh';
import '../styles/home-notice-box.css';
import '../styles/notice-actions.css';
import { Button, DialogHeader } from './ui';

const MascotNotice = lazy(() => import('./MascotNotice'));
const OpenReportList = lazy(() => import('./OpenReportList'));
// お知らせのダイアログのタブ（問題修正の報告もタブで切り替える）
const NOTICE_TABS = ['admin', 'feedback', 'reports'] as const;
type NoticeTab = (typeof NOTICE_TABS)[number];
const MockFeedbackPage = lazy(
  () => import('../pages/learner/MockFeedbackPage'),
);

export default function HomeNoticeBox({
  canCheck,
  onPractice,
}: {
  canCheck: boolean;
  onPractice: (id: number) => void;
}) {
  const [latest, setLatest] = useState<Announcement | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const working = useRef(false);
  const mounted = useRef(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState('');
  const [tab, setTab] = useState<NoticeTab>('admin');
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [feedbackUnread, setFeedbackUnread] = useState<number | null>(null);
  // 取った 1 ページ目は、ダイアログの中の一覧（MascotNotice）にも渡して、同じ通信を 2 回しない
  const [firstPage, setFirstPage] = useState<Awaited<
    ReturnType<typeof getAnnouncements>
  > | null>(null);
  const latestUnread = firstPage?.items.find((item) => !item.checked);
  const tabId = useId();
  const tabButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const { location, go } = usePageRoute();
  useEffect(() => {
    if (
      new URLSearchParams(location.split('?')[1]).get('notice') ===
      'announcements'
    ) {
      if (!dialog.current?.open) dialog.current?.showModal();
    }
  }, [location]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useAnnouncementRefresh(() => {
    if (!working.current) setRetry((n) => n + 1);
  }, [latest?.expires_at ?? null]);
  async function practice(id: number) {
    if (
      working.current ||
      !window.confirm(
        'リンク先の問題を始めますか？\n同じ級で保存している「前回の続き」は、この学習に切り替わります。',
      )
    )
      return;
    working.current = true;
    setStarting(true);
    setStartError('');
    try {
      await startAnnouncementPractice(id, () => {});
      if (mounted.current) {
        dialog.current?.close();
        onPractice(id);
      }
    } catch (reason) {
      if (mounted.current)
        setStartError(
          reason instanceof Error
            ? reason.message
            : 'リンク先の問題を開始できませんでした。',
        );
    } finally {
      working.current = false;
      if (mounted.current) setStarting(false);
    }
  }
  useEffect(() => {
    let active = true;
    getAnnouncements()
      .then((data) => {
        if (active) {
          setFirstPage(data);
          setLatest(data.items[0] ?? null);
          const count =
            data.unread_count !== undefined
              ? data.unread_count
              : data.items.filter((item) => canCheck && !item.checked).length;
          setUnreadCount(count);
          setError(false);
        }
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [retry, canCheck]);
  return (
    <>
      <section
        className="home-notice-box"
        aria-label="マスコットのお知らせ案内"
      >
        <div className="home-notice-header-row">
          <h2>マスコットからのお知らせ</h2>
          {unreadCount > 0 && (
            <span
              className="home-notice-unread-badge"
              role="status"
              aria-label={`未読${unreadCount}件`}
            >
              未読 {unreadCount}件
            </span>
          )}
        </div>
        {loading ? (
          <p role="status">読み込み中…</p>
        ) : error ? (
          <>
            <p role="alert">お知らせを読み込めませんでした。</p>
            <Button
              type="button"
              onClick={() => {
                setLoading(true);
                setError(false);
                setRetry((n) => n + 1);
              }}
            >
              再読み込み
            </Button>
          </>
        ) : unreadCount === 0 ? (
          <p role="status">未読のお知らせはありません。</p>
        ) : latestUnread ? (
          <>
            <p className="home-notice-title">{latestUnread.title}</p>
            <p className="home-notice-preview">{latestUnread.content}</p>
          </>
        ) : (
          <p>一覧から未読のお知らせを確認できます。</p>
        )}
        <button
          type="button"
          className="notice-button-primary"
          aria-haspopup="dialog"
          onClick={() => {
            setStartError('');
            setOpen(true);
            dialog.current?.showModal();
          }}
        >
          {latest ? 'お知らせを見る' : 'お知らせ・採点結果を見る'}
          {unreadCount > 0 && (
            <span className="home-notice-btn-count">
              （未読 {unreadCount}件）
            </span>
          )}
        </button>
      </section>
      <dialog
        ref={dialog}
        className="home-notice-dialog"
        aria-labelledby={`${tabId}-dialog-title`}
        onToggle={(event) => {
          if (event.currentTarget.open) {
            setOpen(true);
            if (new URLSearchParams(location.split('?')[1]).has('notice'))
              setTab('admin');
          }
        }}
        onClose={() => {
          setOpen(false);
          if (new URLSearchParams(location.split('?')[1]).has('notice'))
            go('/home', true);
          setRetry((n) => n + 1);
        }}
        onCancel={(event) => {
          if (working.current || feedbackBusy) event.preventDefault();
        }}
      >
        <DialogHeader
          titleId={`${tabId}-dialog-title`}
          title="お知らせ"
          closeLabel="閉じる"
          closeDisabled={starting || feedbackBusy}
          onClose={() => {
            if (!starting && !feedbackBusy) dialog.current?.close();
          }}
        />
        {starting && <p role="status">リンク先の問題を開いています…</p>}
        {startError && <p role="alert">{startError}</p>}
        {open && (
          <div className="home-notice-split">
            <section className="home-notice-left-pane" aria-label="お知らせ">
              <Suspense
                fallback={<p role="status">お知らせを読み込んでいます…</p>}
              >
                <fieldset
                  className="notice-dialog-controls"
                  disabled={starting}
                >
                  <legend className="visually-hidden">お知らせの操作</legend>
                  <div
                    className="home-notice-tabs"
                    role="tablist"
                    aria-label="お知らせの種類"
                  >
                    {NOTICE_TABS.map((value, index) => (
                      <Button
                        key={value}
                        type="button"
                        role="tab"
                        ref={(element) => {
                          tabButtons.current[index] = element;
                        }}
                        id={`${tabId}-${value}-tab`}
                        aria-controls={`${tabId}-${value}-panel`}
                        aria-selected={tab === value}
                        tabIndex={tab === value ? 0 : -1}
                        variant={tab === value ? 'primary' : 'secondary'}
                        disabled={starting || feedbackBusy}
                        onClick={() => setTab(value)}
                        onKeyDown={(event) => {
                          const last = NOTICE_TABS.length - 1;
                          const next =
                            event.key === 'Home'
                              ? 0
                              : event.key === 'End'
                                ? last
                                : event.key === 'ArrowRight'
                                  ? index === last
                                    ? 0
                                    : index + 1
                                  : event.key === 'ArrowLeft'
                                    ? index === 0
                                      ? last
                                      : index - 1
                                    : null;
                          if (next === null) return;
                          event.preventDefault();
                          setTab(NOTICE_TABS[next]);
                          tabButtons.current[next]?.focus();
                        }}
                      >
                        {value === 'admin'
                          ? '管理者からのお知らせ'
                          : value === 'feedback'
                            ? '採点・フィードバック'
                            : '問題修正の報告'}
                        {value === 'admin' && unreadCount > 0
                          ? `（未読${unreadCount}件）`
                          : ''}
                        {value === 'feedback' &&
                        feedbackUnread !== null &&
                        feedbackUnread > 0
                          ? `（未確認${feedbackUnread}件）`
                          : ''}
                      </Button>
                    ))}
                  </div>
                  <div
                    role="tabpanel"
                    id={`${tabId}-admin-panel`}
                    aria-labelledby={`${tabId}-admin-tab`}
                    hidden={tab !== 'admin'}
                    tabIndex={0}
                  >
                    <MascotNotice
                      canCheck={canCheck}
                      onPractice={(id) => void practice(id)}
                      onUnreadChange={setUnreadCount}
                      firstPage={firstPage}
                      firstPageError={error}
                      onRefresh={() => setRetry((n) => n + 1)}
                    />
                  </div>
                  <div
                    role="tabpanel"
                    id={`${tabId}-feedback-panel`}
                    aria-labelledby={`${tabId}-feedback-tab`}
                    hidden={tab !== 'feedback'}
                    tabIndex={0}
                  >
                    <MockFeedbackPage
                      embedded
                      onBusyChange={setFeedbackBusy}
                      onUnreadChange={setFeedbackUnread}
                    />
                  </div>
                  <div
                    role="tabpanel"
                    id={`${tabId}-reports-panel`}
                    aria-labelledby={`${tabId}-reports-tab`}
                    hidden={tab !== 'reports'}
                    tabIndex={0}
                  >
                    {tab === 'reports' && (
                      <Suspense
                        fallback={
                          <p role="status">報告一覧を読み込んでいます…</p>
                        }
                      >
                        <OpenReportList />
                      </Suspense>
                    )}
                  </div>
                </fieldset>
              </Suspense>
            </section>
          </div>
        )}
      </dialog>
    </>
  );
}
