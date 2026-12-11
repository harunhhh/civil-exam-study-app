import {
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type ComponentPropsWithRef,
} from 'react';
import './ui.css';

export type AutoTextareaProps = Omit<
  ComponentPropsWithRef<'textarea'>,
  'value'
> & {
  unstyled?: boolean;
  value: string;
};

export function AutoTextarea({
  value,
  ref: forwardedRef,
  unstyled = false,
  className = '',
  ...props
}: AutoTextareaProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(forwardedRef, () => ref.current!, []);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    let active = true;
    function fit() {
      if (!active || !element || !element.getClientRects().length) return;
      element.style.height = 'auto';
      const style = getComputedStyle(element);
      const border =
        parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
      element.style.height = `${Math.ceil(element.scrollHeight + border)}px`;
    }
    fit();
    // タブの表示切り替えと画面幅の変化でも、折り返した全文に高さを合わせる。
    let width = element.getBoundingClientRect().width;
    const observer = new ResizeObserver(([entry]) => {
      const nextWidth = entry.target.getBoundingClientRect().width;
      if (width === nextWidth) return;
      width = nextWidth;
      fit();
    });
    observer.observe(element);
    void document.fonts.ready.then(fit);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [value]);
  return (
    <textarea
      {...props}
      ref={ref}
      value={value}
      className={[
        unstyled ? 'experience-auto-textarea' : 'ui-textarea',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    />
  );
}
