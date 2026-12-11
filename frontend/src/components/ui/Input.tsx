import type { ComponentPropsWithRef } from 'react';
import './ui.css';
export type InputProps = ComponentPropsWithRef<'input'> & {
  unstyled?: boolean;
};
export function Input({
  unstyled = false,
  className,
  type,
  ...props
}: InputProps) {
  const styled =
    !unstyled &&
    ![
      'checkbox',
      'radio',
      'range',
      'hidden',
      'file',
      'color',
      'button',
      'submit',
      'reset',
      'image',
    ].includes(type ?? 'text');
  return (
    <input
      {...props}
      type={type}
      className={
        [styled ? 'ui-input' : '', className].filter(Boolean).join(' ') ||
        undefined
      }
    />
  );
}
export type SearchInputProps = Omit<InputProps, 'type'>;
export function SearchInput(props: SearchInputProps) {
  return <Input {...props} type="search" />;
}
