export class ApiError extends Error {
  // Node のテストは型を消すだけで読むので、引数に public を付ける書き方（パラメータプロパティ）は使わない
  status: number;
  // 入力のまちがい（422）で、まちがっていた項目の名前（email・password・name など）
  fields: string[];
  constructor(status: number, message: string, fields: string[] = []) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}
// ログイン状態が使えなくなったときに送るイベント。detail にサーバーの説明文が入る
export const SESSION_ENDED_EVENT = 'shikaku:session-ended';
const FIELD_LABELS: Record<string, string> = {
  email: 'メールアドレス',
  password: 'パスワード',
  name: '氏名',
  role: '権限',
};
type ValidationItem = { loc?: unknown[]; type?: string };
// FastAPI の入力チェック（422）の内容を、項目名入りの日本語にする。知らない項目は一言にまとめる
export function validationMessage(detail: unknown): {
  message: string;
  fields: string[];
} {
  const items = Array.isArray(detail) ? (detail as ValidationItem[]) : [];
  const fields: string[] = [];
  const messages: string[] = [];
  for (const item of items) {
    const field = String(item.loc?.at(-1) ?? '');
    const label = FIELD_LABELS[field];
    if (!label || fields.includes(field)) continue;
    fields.push(field);
    const type = item.type ?? '';
    messages.push(
      type === 'missing'
        ? `${label}を入力してください。`
        : field === 'email' && type === 'value_error'
          ? 'メールアドレスの形式が正しくありません。'
          : type === 'string_too_long'
            ? `${label}が長すぎます。`
            : type === 'string_too_short'
              ? `${label}が短すぎます。`
              : `${label}の入力内容を確認してください。`,
    );
  }
  return {
    message: messages.join(' ') || '入力内容を確認してください。',
    fields,
  };
}
export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...options,
      credentials: 'same-origin',
      headers: {
        ...(options.body && !(options.body instanceof FormData)
          ? { 'Content-Type': 'application/json' }
          : {}),
        ...options.headers,
      },
    });
  } catch {
    throw new ApiError(
      0,
      'サーバーに接続できません。起動状態を確認してください。',
    );
  }
  if (!response.ok) {
    let message = '処理に失敗しました。';
    let fields: string[] = [];
    try {
      const body = await response.json();
      if (typeof body.detail === 'string') message = body.detail;
      else if (response.status === 422)
        ({ message, fields } = validationMessage(body.detail));
    } catch {
      if (response.status >= 500) message = 'サーバーに接続できません。';
    }
    // ログイン中の操作で401になったら（別の場所でのログイン・期限切れ）、画面全体へ知らせる。
    // ログイン・登録・状態確認（/auth/...）は、それぞれの画面で結果を扱う
    if (
      response.status === 401 &&
      !path.startsWith('/auth/') &&
      typeof window !== 'undefined'
    )
      window.dispatchEvent(
        new CustomEvent(SESSION_ENDED_EVENT, { detail: message }),
      );
    throw new ApiError(response.status, message, fields);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
export type CurrentUser = {
  name?: string;
  id: number;
  email: string;
  role: 'learner' | 'admin';
  is_studying?: boolean;
};
export type LiveQuestion = {
  question_id: number;
  grade: number;
  year: number;
  field: string;
  text: string;
  question_type?: string;
  peer_review_required?: boolean;
  sub_questions?: { number: number; text: string }[];
  // 問題の図（表・グラフなど）。登録した順
  images: { label: string | null; url: string }[];
  blanks: {
    blank_id: number;
    label: string;
    choices: string[] | null;
    choice_images?: Record<string, { label: string | null; url: string }[]>;
    sub_question_number?: number | null;
  }[];
};
