import type { ComponentPropsWithRef, ElementType } from 'react';
import './ui.css';

export type MessageProps<T extends 'p' | 'div' = 'p'> =
  ComponentPropsWithRef<T> & {
    as?: T;
    // info：案内（緑の枠）、success：成功、error：エラー（赤）
    tone?: 'info' | 'success' | 'error';
  };

/** 画面の中に出すメッセージ。エラーは赤で、読み上げにすぐ伝わるよう role="alert" にする。 */
export function Message<T extends 'p' | 'div' = 'p'>({
  as,
  tone = 'info',
  className,
  role,
  ...props
}: MessageProps<T>) {
  const Component = (as ?? 'p') as ElementType;
  return (
    <Component
      {...props}
      role={role ?? (tone === 'error' ? 'alert' : 'status')}
      className={['ui-message', `ui-message--${tone}`, className]
        .filter(Boolean)
        .join(' ')}
    />
  );
}

export type EmptyStateProps = ComponentPropsWithRef<'p'>;

/** 0 件のときの表示。どの画面でも同じ、枠付きのカードで出す。 */
export function EmptyState({ className, ...props }: EmptyStateProps) {
  return (
    <p
      {...props}
      className={['empty-records', className].filter(Boolean).join(' ')}
    />
  );
}
