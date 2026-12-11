import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { classificationPlacement } from './classificationFilterModel';
import '../styles/classification-filter.css';

/** ダイアログの中で開くときは、ポップアップをその枠の内側（上下左右 8px）に収める */
function dialogBounds(element: HTMLElement) {
  const dialog = element.closest('dialog');
  if (!dialog) return undefined;
  const rect = dialog.getBoundingClientRect();
  return {
    left: rect.left + 8,
    right: rect.right - 8,
    top: Math.max(rect.top + 8, 12),
    bottom: Math.min(rect.bottom - 8, innerHeight - 12),
  };
}

export default function FilterPopover({
  label,
  valueLabel,
  ariaLabel,
  disabled = false,
  disabledReason,
  title,
  searchLabel,
  menuWidth = 720,
  onOpen,
  children,
}: {
  label: string;
  valueLabel: string;
  ariaLabel?: string;
  disabled?: boolean;
  disabledReason?: string;
  title?: string;
  searchLabel?: string;
  menuWidth?: number;
  onOpen?: () => void;
  children: (context: { query: string; close: () => void }) => ReactNode;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [restoreFocus, setRestoreFocus] = useState(false);
  useEffect(() => {
    if (!open && restoreFocus) trigger.current?.focus();
  }, [open, restoreFocus]);
  const [placement, setPlacement] =
    useState<ReturnType<typeof classificationPlacement>>();
  useEffect(() => {
    if (!open) return;
    if (search.current) search.current.focus();
    else
      (
        popup.current?.querySelector<HTMLButtonElement>(
          '[aria-pressed="true"]',
        ) ??
        popup.current?.querySelector<HTMLButtonElement>(
          '.classification-option',
        )
      )?.focus();
    const leave = (event: Event) => {
      if (event.target instanceof Node && !root.current?.contains(event.target))
        setOpen(false);
    };
    const reposition = (event?: Event) => {
      if (
        event?.type === 'scroll' &&
        event.target instanceof Node &&
        root.current?.contains(event.target)
      )
        return;
      if (!trigger.current) return;
      const rect = trigger.current.getBoundingClientRect();
      if (rect.bottom <= 0 || rect.top >= innerHeight) {
        setOpen(false);
        return;
      }
      const style = popup.current ? getComputedStyle(popup.current) : null;
      const height =
        content.current && style
          ? content.current.scrollHeight +
            parseFloat(style.paddingTop) +
            parseFloat(style.paddingBottom) +
            2
          : undefined;
      setPlacement(
        classificationPlacement(
          rect,
          document.documentElement.clientWidth,
          innerHeight,
          height,
          menuWidth,
          dialogBounds(trigger.current),
        ),
      );
    };
    const observer = new ResizeObserver(() => reposition());
    if (content.current) observer.observe(content.current);
    window.addEventListener('resize', reposition);
    document.addEventListener('scroll', reposition, true);
    document.addEventListener('pointerdown', leave);
    document.addEventListener('focusin', leave);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', reposition);
      document.removeEventListener('scroll', reposition, true);
      document.removeEventListener('pointerdown', leave);
      document.removeEventListener('focusin', leave);
    };
  }, [open, menuWidth]);
  function close() {
    setRestoreFocus(true);
    setOpen(false);
  }
  return (
    <div
      ref={root}
      className="dialog-field classification-filter"
      onKeyDown={(event) => {
        if (
          open &&
          event.key === 'Escape' &&
          !event.nativeEvent.isComposing &&
          event.nativeEvent.keyCode !== 229
        ) {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      <span>{label}</span>
      <button
        ref={trigger}
        type="button"
        className="classification-trigger"
        disabled={disabled}
        title={disabled ? (disabledReason ?? title) : (title ?? valueLabel)}
        aria-label={`${ariaLabel ?? `${label}で絞り込み`}：${valueLabel}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? `${id}-panel` : undefined}
        onClick={() => {
          if (open) {
            close();
            return;
          }
          if (trigger.current)
            setPlacement(
              classificationPlacement(
                trigger.current.getBoundingClientRect(),
                document.documentElement.clientWidth,
                innerHeight,
                undefined,
                menuWidth,
                dialogBounds(trigger.current),
              ),
            );
          setRestoreFocus(false);
          setQuery('');
          onOpen?.();
          setOpen(true);
        }}
      >
        <span>{valueLabel}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div
          ref={popup}
          className="classification-popup"
          style={placement}
          id={`${id}-panel`}
          role="dialog"
          aria-label={`${label}を選ぶ`}
        >
          <div ref={content} className="classification-content">
            <div className="classification-popup-heading">
              <strong>{label}を選ぶ</strong>
              <button
                type="button"
                aria-label={`${label}メニューを閉じる`}
                onClick={close}
              >
                ×
              </button>
            </div>
            {searchLabel && (
              <label className="classification-search">
                {searchLabel}
                <input
                  ref={search}
                  type="search"
                  placeholder={searchLabel}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (
                      event.key === 'Enter' &&
                      !event.nativeEvent.isComposing &&
                      event.nativeEvent.keyCode !== 229
                    ) {
                      event.preventDefault();
                    }
                  }}
                />
              </label>
            )}
            {children({ query, close })}
          </div>
        </div>
      )}
    </div>
  );
}
