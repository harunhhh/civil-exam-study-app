/**
 * ログイン・登録のメール欄に最初から入れる「@ドメイン」。
 * 会社のドメインを画面のコードに直書きしないよう、サーバーの設定
 * （.env の SHIKAKU_REGISTRATION_ALLOWED_DOMAINS の 1 つ目）を、アプリの起動時に一度だけ読む。
 * 読めなかったとき・設定が空のときは ''（欄は空のまま）。
 */
let suffix = '';

export function emailSuffix() {
  return suffix;
}

export function setEmailSuffix(value: string | null | undefined) {
  suffix = value ?? '';
}

/** main.tsx が最初の描画の前に呼ぶ。失敗しても起動は止めない */
export async function loadEmailSuffix() {
  try {
    const response = await fetch('/api/auth/email-domain', {
      credentials: 'same-origin',
    });
    if (response.ok) {
      const data = (await response.json()) as { suffix?: string | null };
      setEmailSuffix(data.suffix);
    }
  } catch {
    setEmailSuffix('');
  }
}
