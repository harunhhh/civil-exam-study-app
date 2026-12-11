import type { HTMLAttributes } from 'react';
import './ui.css';
export type FieldProps = HTMLAttributes<HTMLElement> & {
  as?: 'label' | 'div';
  htmlFor?: string;
  unstyled?: boolean;
};
export function Field({
  as: Tag = 'label',
  unstyled = false,
  className,
  children,
  ...props
}: FieldProps) {
  return (
    <Tag
      {...props}
      className={[unstyled ? 'dialog-field' : 'ui-field', className]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </Tag>
  );
}
