import { useHistoryLeave } from '../../navigation/usePageRoute';
import { api, ApiError, type CurrentUser } from '../../api/client';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { emailSuffix } from '../../registrationEmail';
import EmailInput from '../../components/EmailInput';
import { Message } from '../../components/ui/Message';
import '../../styles/login-lock.css';

// 開発用プレビューの案内だけは、エラーではないので緑で出す
const PREVIEW_LOGIN_NOTICE =
  '開発用プレビューではログインしません。通常のログイン画面から操作してください。';

// docs/design/phase2_api.md のログインロック応答。他の403と区別する。
const ACCOUNT_LOCKED_MESSAGE =
  'このアカウントは連続してログインに失敗したためロックされています。管理者にロック解除を依頼してください。';

type BrandAssetProps = {
  filename: string;
  alt: string;
  className: string;
};

function BrandAsset({ filename, alt, className }: BrandAssetProps) {
  const [unavailable, setUnavailable] = useState(false);
  if (unavailable) {
    return alt ? <span className={className}>{alt}</span> : null;
  }
  return (
    <img
      src={`/private-assets/${encodeURIComponent(filename)}`}
      alt={alt}
      className={className}
      onError={() => setUnavailable(true)}
    />
  );
}

export default function S01LoginPage({
  onSuccess,
}: {
  onSuccess?: (user: CurrentUser) => void;
}) {
  const userIdRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const [emailValue, setEmailValue] = useState(emailSuffix);
  const [showPassword, setShowPassword] = useState(false);
  // 共用のPCでは外せるよう、初期値は保持しない
  const [remember, setRemember] = useState(false);
  const [errors, setErrors] = useState({ userId: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [locked, setLocked] = useState(false);
  const lockTitle = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (locked) lockTitle.current?.focus();
  }, [locked]);
  useHistoryLeave((proceed) => {
    if (!busy) proceed();
  });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const email = userIdRef.current?.value.trim() ?? '';
    const userIdMissing = !email;
    // 初期入力されたドメインだけでは、ログインを送信しない。
    const emailLocalMissing = !userIdMissing && email.startsWith('@');
    const password = passwordRef.current?.value ?? '';
    const passwordMissing = !password;
    setErrors({
      userId: userIdMissing
        ? 'メールアドレスを入力してください。'
        : emailLocalMissing
          ? '@より前を入力してください。'
          : '',
      password: passwordMissing ? 'パスワードを入力してください。' : '',
    });
    setNotice('');
    if (userIdMissing || emailLocalMissing) {
      userIdRef.current?.focus();
    } else if (passwordMissing) {
      passwordRef.current?.focus();
    } else {
      if (!onSuccess) {
        setNotice(PREVIEW_LOGIN_NOTICE);
        return;
      }
      setBusy(true);
      try {
        const user = await api<CurrentUser>('/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            email: email.toLowerCase(),
            password,
            remember,
          }),
        });
        if (passwordRef.current) passwordRef.current.value = '';
        setLocked(false);
        onSuccess(user);
      } catch (error) {
        // 通信中に別アカウントへ入力を変えた場合、前の応答を表示しない。
        if (
          userIdRef.current?.value.trim().toLowerCase() !== email.toLowerCase()
        )
          return;
        const accountLocked =
          error instanceof ApiError &&
          error.status === 403 &&
          error.message === ACCOUNT_LOCKED_MESSAGE;
        setLocked(accountLocked);
        if (!accountLocked)
          setNotice(
            error instanceof Error ? error.message : 'ログインに失敗しました。',
          );
      } finally {
        setBusy(false);
      }
    }
  }

  return (
    <div className="login-page">
      <a className="skip-link" href="#login-form">
        ログインフォームへ移動
      </a>
      <header className="login-header">
        <div className="company-brand" aria-label="〇〇建設株式会社">
          <BrandAsset
            filename="company-logo.png"
            alt=""
            className="company-symbol"
          />
          <BrandAsset
            filename="company-logo-text.png"
            alt="〇〇建設株式会社"
            className="company-wordmark"
          />
        </div>
        <span className="header-label">施工管理技士 学習アプリ</span>
      </header>
      <main className="login-main">
        <section
          className={`welcome ${locked ? 'welcome-locked' : ''}`}
          aria-labelledby="welcome-title"
        >
          <p className="welcome-eyebrow">毎日の学びが、明日の力になる。</p>
          <h1 id="welcome-title">
            一歩ずつ、
            <br />
            合格へ。
          </h1>
          <p className="welcome-description">
            現場で活きる知識を、あなたのペースで。
            <br />
            施工管理技士の学習を、ここから始めましょう。
          </p>
          <div
            className={`mascot-scene ${locked ? 'mascot-scene-locked' : ''}`}
          >
            {locked ? (
              <div className="mascot-message login-lock-bubble" role="alert">
                <h3 ref={lockTitle} tabIndex={-1}>
                  アカウントがロックされています
                </h3>
                <p>
                  ログインに続けて失敗したため、ログインを停止しています。
                  管理者にロック解除を依頼してください。
                </p>
                <p>時間がたっても自動では解除されません。</p>
              </div>
            ) : (
              <span className="mascot-message">一緒にがんばろう！</span>
            )}
            <BrandAsset
              filename="mascot.png"
              alt="マスコット"
              className="login-mascot"
            />
          </div>
        </section>
        <section className="login-card" aria-labelledby="login-title">
          <div className="card-heading">
            <span className="small-label">施工管理技士 学習アプリ</span>
            <h2 id="login-title">ログイン</h2>
            <p>会社のメールアドレスとパスワードを入力してください。</p>
          </div>
          <form id="login-form" onSubmit={handleSubmit} noValidate>
            <div className="form-field">
              <label htmlFor="user-id">メールアドレス</label>
              <EmailInput
                ref={userIdRef}
                id="user-id"
                name="user_id"
                value={emailValue}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
                aria-invalid={Boolean(errors.userId)}
                aria-describedby={errors.userId ? 'user-id-error' : undefined}
                onChange={(event) => {
                  setEmailValue(event.currentTarget.value);
                  setLocked(false);
                  setErrors((previous) => ({ ...previous, userId: '' }));
                  setNotice('');
                }}
              />
              {errors.userId && (
                <p className="field-error" id="user-id-error">
                  {errors.userId}
                </p>
              )}
            </div>
            <div className="form-field">
              <label htmlFor="password">パスワード</label>
              <div className="password-input">
                <input
                  ref={passwordRef}
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                  placeholder="パスワードを入力"
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={
                    errors.password ? 'password-error' : undefined
                  }
                  onChange={() => {
                    setErrors((previous) => ({ ...previous, password: '' }));
                    setNotice('');
                  }}
                />
                <button
                  type="button"
                  className="password-toggle"
                  aria-controls="password"
                  aria-label={`パスワードを${showPassword ? '隠す' : '表示'}`}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((previous) => !previous)}
                >
                  {showPassword ? '隠す' : '表示'}
                </button>
              </div>
              {errors.password && (
                <p className="field-error" id="password-error">
                  {errors.password}
                </p>
              )}
            </div>
            <label className="login-remember">
              <input
                type="checkbox"
                checked={remember}
                onChange={(event) => setRemember(event.target.checked)}
              />
              ログイン状態を保持する（30日）
            </label>
            <p className="field-hint">
              共用のパソコンではチェックしないでください。
            </p>
            <button className="login-submit" type="submit" disabled={busy}>
              {busy ? 'ログイン中…' : 'ログイン'}
              <span aria-hidden="true">→</span>
            </button>
            <div className="login-notice" role="status">
              {notice && (
                <Message
                  role="none"
                  tone={notice === PREVIEW_LOGIN_NOTICE ? 'info' : 'error'}
                >
                  {notice}
                </Message>
              )}
            </div>
          </form>
          <div className="login-help">
            <p>パスワードを忘れた方へ</p>
            <span>管理者にパスワードのリセットを依頼してください。</span>
          </div>
        </section>
      </main>
      <footer className="login-footer">
        <span>〇〇建設株式会社</span>
        <span>施工管理技士 学習アプリ</span>
      </footer>
    </div>
  );
}
