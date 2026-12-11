import type { ComponentPropsWithRef } from 'react';
import './ui.css';
export type ButtonProps = ComponentPropsWithRef<'button'> & {
  // danger は削除など、取り消せない操作（赤い枠・薄い赤の背景）
  variant?: 'primary' | 'secondary' | 'plain' | 'danger';
  /** Compatibility for existing screen CSS. New callers use the default styling. */
  unstyled?: boolean;
};
export function Button({
  variant = 'secondary',
  unstyled = false,
  className,
  type,
  ...props
}: ButtonProps) {
  const appearance = unstyled
    ? variant === 'primary'
      ? 'dialog-primary'
      : variant === 'secondary'
        ? 'mypage-back'
        : ''
    : `ui-button ui-button--${variant}`;
  return (
    <button
      {...props}
      type={type ?? (unstyled ? undefined : 'button')}
      className={[appearance, className].filter(Boolean).join(' ') || undefined}
    />
  );
}
