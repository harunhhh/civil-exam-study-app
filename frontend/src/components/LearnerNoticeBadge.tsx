import { useAnnouncementRefresh } from './useAnnouncementRefresh';
import { useEffect, useState } from 'react';
import { getAnnouncements } from '../api/announcements';
import { usePreviewAccess } from './PreviewAccessContext';

export default function LearnerNoticeBadge({
  onNavigateNotice,
}: {
  onNavigateNotice?: () => void;
}) {
  const { isAdmin, currentUser } = usePreviewAccess();
  const [unreadCount, setUnreadCount] = useState<number>(0);

  const [retry, setRetry] = useState(0);
  useAnnouncementRefresh(() => setRetry((n) => n + 1));
  useEffect(() => {
    if (isAdmin || currentUser?.role !== 'learner') {
      return;
    }
    let active = true;
    getAnnouncements()
      .then((data) => {
        if (active) {
          const count =
            data.unread_count !== undefined
              ? data.unread_count
              : data.items.filter((i) => !i.checked).length;
          setUnreadCount(count);
        }
      })
      .catch(() => {
        if (active) setUnreadCount(0);
      });
    return () => {
      active = false;
    };
  }, [isAdmin, currentUser, retry]);

  if (isAdmin || currentUser?.role !== 'learner' || unreadCount <= 0) {
    return null;
  }

  return (
    <button
      type="button"
      className="learner-notice-badge-btn"
      onClick={onNavigateNotice}
      aria-label={`お知らせに未読が${unreadCount}件あります。クリックでお知らせを開きます`}
      title="マスコットのお知らせ"
    >
      <span className="learner-notice-icon" aria-hidden="true">
        🔔
      </span>
      <span>お知らせ</span>
      <span className="learner-notice-badge-count">{unreadCount}</span>
    </button>
  );
}
