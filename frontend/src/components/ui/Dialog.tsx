import type { ComponentPropsWithRef, ReactNode } from 'react';
import { Button } from './Button';
import './ui.css';
export type DialogHeaderProps = {
  titleId: string;
  title: ReactNode;
  closeLabel?: string;
  closeText?: string;
  closeVariant?: 'plain' | 'secondary';
  // 保存中など、閉じてはいけないときに × を押せなくする
  closeDisabled?: boolean;
  onClose: () => void;
  unstyled?: boolean;
};
export function DialogHeader({
  titleId,
  title,
  closeLabel = 'ウィンドウを閉じる',
  onClose,
  closeText = '×',
  closeVariant = 'plain',
  closeDisabled,
  unstyled = false,
}: DialogHeaderProps) {
  return (
    <div className={unstyled ? 'dialog-top' : 'ui-dialog-header'}>
      <h2 id={titleId}>{title}</h2>
      <Button
        type="button"
        variant={closeVariant}
        unstyled={unstyled}
        aria-label={closeLabel}
        disabled={closeDisabled}
        onClick={onClose}
      >
        {closeText}
      </Button>
    </div>
  );
}
export type DialogProps = ComponentPropsWithRef<'dialog'> & {
  size?: 'content' | 'wide';
};
/** Native dialog: callers own showModal/close, state and unsaved-change guards. */
export function Dialog({ size = 'wide', className, ...props }: DialogProps) {
  return (
    <dialog
      {...props}
      className={['ui-dialog', `ui-dialog--${size}`, className]
        .filter(Boolean)
        .join(' ')}
    />
  );
}
