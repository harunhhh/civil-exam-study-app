import { useEffect, useRef, useState } from 'react';
import { Button } from './ui/Button';

// 通知を画面の上の方に固定して出す。スクロールしていても見えるようにするため。
// 3秒で自動で消す（エラーも同じ）。「保存しています…」など処理中の表示は persistent で出し続ける。
export const NOTICE_DISPLAY_MS = 3000;

type Props = {
  message: string;
  error?: boolean;
  persistent?: boolean;
  // 消えたときに呼ぶ。通知の state を空に戻すと、同じ文の通知をもう一度出せる
  onDismiss?: () => void;
};

export default function FloatingNotice(props: Props) {
  return (
    <div className="floating-notice-region" aria-live="polite">
      {/* 文が変わるたびに作り直して、表示と3秒のタイマーをやり直す */}
      {props.message && <NoticeBody key={props.message} {...props} />}
    </div>
  );
}

function NoticeBody({ message, error, persistent, onDismiss }: Props) {
  const [open, setOpen] = useState(true);
  const dismissRef = useRef(onDismiss);
  useEffect(() => {
    dismissRef.current = onDismiss;
  });
  function close() {
    setOpen(false);
    dismissRef.current?.();
  }
  useEffect(() => {
    if (persistent) return;
    const timer = window.setTimeout(() => {
      setOpen(false);
      dismissRef.current?.();
    }, NOTICE_DISPLAY_MS);
    return () => window.clearTimeout(timer);
  }, [persistent]);
  if (!open) return null;
  return (
    <div
      className={`floating-notice ${error ? 'is-error' : ''}`}
      role={error ? 'alert' : 'status'}
    >
      <span className="floating-notice-message">{message}</span>
      <Button
        type="button"
        variant="plain"
        className="floating-notice-close"
        aria-label="通知を閉じる"
        onClick={close}
      >
        ×
      </Button>
    </div>
  );
}
