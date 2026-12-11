import { useEffect, useRef } from 'react';

export const ANNOUNCEMENTS_CHANGED = 'shikaku:announcements-changed';

// 予約の公開と表示終了を、画面を開いたままでも反映する。非表示タブでは取得しない。
export function useAnnouncementRefresh(
  refresh: () => void,
  expires: (string | null)[] = [],
) {
  const callback = useRef(refresh);
  useEffect(() => {
    callback.current = refresh;
  }, [refresh]);
  useEffect(() => {
    const update = () => {
      if (document.visibilityState === 'visible') callback.current();
    };
    const timer = window.setInterval(update, 30_000);
    window.addEventListener('focus', update);
    window.addEventListener(ANNOUNCEMENTS_CHANGED, update);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', update);
      window.removeEventListener(ANNOUNCEMENTS_CHANGED, update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  const deadline = Math.min(
    ...expires.filter((x): x is string => Boolean(x)).map(Date.parse),
  );
  useEffect(() => {
    const delay = deadline - Date.now();
    if (!Number.isFinite(delay) || delay <= 0) return;
    const timer = window.setTimeout(
      () => callback.current(),
      Math.min(delay + 20, 2_147_483_647),
    );
    return () => window.clearTimeout(timer);
  }, [deadline]);
}
