/**
 * 採点の状態と、採点を頼む操作の言葉。画面ごとに言い方がばらばらにならないよう、ここにまとめる。
 * - 未依頼（保存のみ）：まだ送っていない
 * - 採点待ち：依頼済みで、正誤とコメントを待っている
 * - 採点済み：結果が届いている
 */
export const REVIEW_STATUS = {
  draft: '未依頼（保存のみ）',
  pending: '採点待ち',
  reviewed: '採点済み',
} as const;

export const REVIEW_REQUEST = {
  button: '採点を依頼する',
  sending: '依頼しています…',
  /** 何を送るか（「この時点の〇〇の解答」）と、依頼したあとの扱いを添えて確かめる */
  confirm: (what: string, after: string) =>
    `この時点の${what}で採点を依頼します。${after}よろしいですか？`,
  done: '採点を依頼しました。採点結果はお知らせの「採点・フィードバック」に届きます。',
  failed: '採点を依頼できませんでした。',
} as const;
