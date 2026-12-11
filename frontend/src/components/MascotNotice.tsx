import { useEffect, useRef, useState } from 'react';
import {
  checkAnnouncement,
  getAnnouncements,
  type Announcement,
} from '../api/announcements';
import '../styles/announcements.css';
import '../styles/notice-actions.css';
import LocalImage from './LocalImage';
import {
  ANNOUNCEMENTS_CHANGED,
  useAnnouncementRefresh,
} from './useAnnouncementRefresh';
import {
  isTextOnlyAnnouncement,
  linkedQuestionCount,
  linkedQuestionLabel,
} from './announcementLinks';

// ホームへの配置は担当C。ユーザ切り替え時はkeyにcurrentUser.idを指定する。
type AnnouncementPage = Awaited<ReturnType<typeof getAnnouncements>>;

export default function MascotNotice({
  canCheck,
  onPractice,
  onUnreadChange,
  firstPage,
  firstPageError = false,
  onRefresh,
}: {
  canCheck: boolean;
  onPractice: (id: number) => void;
  onUnreadChange?: (count: number) => void;
  // 親（ホーム）が取った 1 ページ目。渡されたときは 1 ページ目を自分では取らない（同じ通信を 2 回しない）
  firstPage?: AnnouncementPage | null;
  firstPageError?: boolean;
  onRefresh?: () => void;
}) {
  const [ownItems, setOwnItems] = useState<Announcement[] | null>(null);
  const [page, setPage] = useState(1);
  const [ownMore, setMore] = useState(false);
  const [retry, setRetry] = useState(0);
  const [ownError, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState<number | null>(null);
  // 「確認した」を押した直後の表示。保存の結果を待たずに出す（失敗したら戻す）
  const [checkedOverride, setCheckedOverride] = useState<
    Record<number, boolean>
  >({});
  const working = useRef(false);
  const requestVersion = useRef(0);
  const fromParent = firstPage !== undefined && page === 1;
  const items =
    (fromParent ? (firstPage?.items ?? null) : ownItems)?.map((row) =>
      row.announcement_id in checkedOverride
        ? { ...row, checked: checkedOverride[row.announcement_id] }
        : row,
    ) ?? null;
  const more = fromParent ? (firstPage?.has_more ?? false) : ownMore;
  const error = fromParent
    ? firstPageError
      ? 'お知らせを読み込めませんでした。'
      : ''
    : ownError;
  useAnnouncementRefresh(
    () => {
      // 1 ページ目は、親が同じきっかけで取り直す
      if (!working.current && !fromParent) setRetry((n) => n + 1);
    },
    items?.map((item) => item.expires_at) ?? [],
  );
  useEffect(() => {
    if (fromParent) return;
    let active = true;
    const version = ++requestVersion.current;
    getAnnouncements(false, page)
      .then((value) => {
        if (active && version === requestVersion.current) {
          setOwnItems(value.items);
          setMore(value.has_more);
          setError('');
          if (value.unread_count !== undefined)
            onUnreadChange?.(value.unread_count);
        }
      })
      .catch(() => {
        if (active && version === requestVersion.current)
          setError('お知らせを読み込めませんでした。');
      });
    return () => {
      active = false;
    };
  }, [retry, page, onUnreadChange, fromParent]);
  return (
    <section className="mascot-notices" aria-label="マスコットからのお知らせ">
      <LocalImage
        filename="mascot.png"
        alt="マスコット"
        className="mascot-notice-mascot"
      />
      <h2>マスコットからのお知らせ</h2>
      {error && (
        <p role="alert">
          {error}
          <button
            onClick={() =>
              fromParent && onRefresh ? onRefresh() : setRetry((v) => v + 1)
            }
            type="button"
          >
            再読み込み
          </button>
        </p>
      )}
      {actionError && <p role="alert">{actionError}</p>}
      {!items && !error && <p role="status">読み込み中…</p>}
      {items?.length === 0 && <p>お知らせはありません。</p>}
      {items?.map((item) => (
        <article className="mascot-notice-bubble" key={item.announcement_id}>
          <h3>{item.title}</h3>
          <p className="notice-content">{item.content}</p>
          {(
            item.mock_exams ??
            (item.mock_exam_id
              ? [
                  {
                    mock_exam_id: item.mock_exam_id,
                    title: item.mock_exam_title ?? '選択された試験',
                  },
                ]
              : [])
          ).map((exam) => (
            <p key={exam.mock_exam_id}>
              <a
                className="notice-link-button"
                href={`/mock-exams?exam=${'delivery_exam_id' in exam ? (exam.delivery_exam_id ?? exam.mock_exam_id) : exam.mock_exam_id}`}
              >
                模擬試験「{exam.title}」を開く
              </a>
            </p>
          ))}
          {linkedQuestionCount(item) > 0 &&
            item.practice_available !== false && (
              <button
                type="button"
                className="notice-button-primary"
                onClick={() => onPractice(item.announcement_id)}
              >
                リンクの{linkedQuestionLabel(item)}を解く
              </button>
            )}
          {linkedQuestionCount(item) > 0 &&
            item.practice_available === false && (
              // ボタンが黙って消えないよう、解けない理由を出す
              <p className="notice-practice-unavailable" role="note">
                このリンクは解けません
                {item.practice_unavailable_reason
                  ? `（${item.practice_unavailable_reason}）`
                  : ''}
                。管理者にお知らせください。
              </p>
            )}
          {canCheck && isTextOnlyAnnouncement(item) && (
            <button
              type="button"
              className="notice-button-primary"
              disabled={busy !== null || item.checked}
              onClick={async () => {
                if (working.current || item.checked) return;
                working.current = true;
                requestVersion.current++;
                setBusy(item.announcement_id);
                setActionError('');
                setCheckedOverride((current) => ({
                  ...current,
                  [item.announcement_id]: true,
                }));
                try {
                  await checkAnnouncement(item.announcement_id, true);
                  setActionError('');
                } catch {
                  setCheckedOverride((current) => ({
                    ...current,
                    [item.announcement_id]: false,
                  }));
                  setActionError(
                    '確認を保存できませんでした。もう一度お試しください。',
                  );
                } finally {
                  working.current = false;
                  setBusy(null);
                  window.dispatchEvent(new Event(ANNOUNCEMENTS_CHANGED));
                }
              }}
            >
              {busy === item.announcement_id
                ? '保存中…'
                : item.checked
                  ? '確認済み'
                  : '確認した'}
            </button>
          )}
        </article>
      ))}
      <button
        type="button"
        disabled={page === 1 || busy !== null}
        onClick={() => {
          setOwnItems(null);
          setPage((v) => v - 1);
        }}
      >
        前のお知らせ
      </button>
      <button
        type="button"
        disabled={!more || busy !== null}
        onClick={() => {
          setOwnItems(null);
          setPage((v) => v + 1);
        }}
      >
        次のお知らせ
      </button>
    </section>
  );
}
