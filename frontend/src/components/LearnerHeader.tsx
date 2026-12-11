import { navigateWithLeave } from '../navigation/usePageRoute';
import { userInitial } from '../utils/userInitial';
import { usePreviewAccess } from './PreviewAccessContext';
import { useEffect, useRef } from 'react';
import LocalImage from './LocalImage';
import AdminReportNotice from './AdminReportNotice';
import LearnerNoticeBadge from './LearnerNoticeBadge';

export default function LearnerHeader({
  activePage,
  onHome,
  onMyPage,
  onExit,
  onAdminNavigate,
}: {
  activePage: 'home' | 'mypage' | 'quiz' | 'report' | 'admin';
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
  onAdminNavigate?: () => void;
}) {
  const { isAdmin, onAdmin, currentUser } = usePreviewAccess();
  const accountRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      if (
        accountRef.current &&
        !accountRef.current.contains(event.target as Node)
      )
        accountRef.current.open = false;
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape' && accountRef.current?.open) {
        accountRef.current.open = false;
        accountRef.current.querySelector('summary')?.focus();
      }
    }
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, []);
  function navigate(callback: () => void) {
    if (accountRef.current) accountRef.current.open = false;
    callback();
  }
  return (
    <header className="home-header">
      <div className="home-header-inner">
        <button
          className="home-brand brand-home-button"
          type="button"
          onClick={() => navigate(onHome)}
          aria-label="ホームへ戻る"
        >
          <LocalImage
            filename="company-logo.png"
            alt=""
            className="home-symbol"
          />
          <LocalImage
            filename="company-logo-text.png"
            alt="〇〇建設株式会社"
            className="home-wordmark"
          />
        </button>
        <div className="header-account-actions">
          <AdminReportNotice />
          {typeof LearnerNoticeBadge !== 'undefined' && (
            <LearnerNoticeBadge
              onNavigateNotice={() =>
                navigate(() => navigateWithLeave('/home?notice=announcements'))
              }
            />
          )}
          {isAdmin && (
            <button
              type="button"
              className="admin-menu-button"
              onClick={() => navigate(onAdminNavigate ?? onAdmin)}
              aria-current={activePage === 'admin' ? 'page' : undefined}
            >
              管理者メニュー
            </button>
          )}
          <details className="account-menu" ref={accountRef}>
            <summary>
              <span className="account-avatar" aria-hidden="true">
                {userInitial(currentUser?.name)}
              </span>
              <span>
                <small>
                  {currentUser ? 'ログイン中' : 'ログイン中（プレビュー）'}
                </small>
                <strong>
                  {currentUser
                    ? currentUser.email
                    : isAdmin
                      ? 'サンプル管理者さん'
                      : 'サンプルユーザさん'}
                </strong>
              </span>
              <span className="account-chevron" aria-hidden="true">
                ⌄
              </span>
            </summary>
            <div className="account-dropdown">
              <button
                type="button"
                onClick={() => navigate(onHome)}
                aria-current={activePage === 'home' ? 'page' : undefined}
              >
                ホーム
              </button>
              <button
                type="button"
                onClick={() => navigate(onMyPage)}
                aria-current={activePage === 'mypage' ? 'page' : undefined}
              >
                マイページ
              </button>
              <button type="button" onClick={onExit}>
                ログアウト {!currentUser && <small>プレビューを終了</small>}
              </button>
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}
