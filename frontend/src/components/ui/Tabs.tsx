import { useRef, type ReactNode } from 'react';
import { Button } from './Button';
import './ui.css';

export type TabItem<T extends string> = { value: T; label: ReactNode };

export type TabsProps<T extends string> = {
  items: readonly TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  /** タブの並びの名前（読み上げ用） */
  label: string;
  /** タブの id は `${idPrefix}-tab-${value}`、中身の id は `${idPrefix}-panel-${value}` */
  idPrefix: string;
  /** タブごとの中身（role="tabpanel"）があるときは true。aria-controls を付ける */
  withPanels?: boolean;
  disabled?: boolean;
  className?: string;
};

/**
 * タブの並び。選んでいるタブは緑（primary）、ほかは白（secondary）。
 * 左右キーで前後へ（端では反対の端へ回る）、Home・End で最初・最後へ移り、選び直す。
 */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  label,
  idPrefix,
  withPanels = false,
  disabled = false,
  className,
}: TabsProps<T>) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div
      role="tablist"
      aria-label={label}
      className={['ui-tabs', className].filter(Boolean).join(' ')}
    >
      {items.map((item, index) => {
        const selected = item.value === value;
        return (
          <Button
            key={item.value}
            ref={(element) => {
              buttons.current[index] = element;
            }}
            id={`${idPrefix}-tab-${item.value}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={
              withPanels ? `${idPrefix}-panel-${item.value}` : undefined
            }
            tabIndex={selected ? 0 : -1}
            variant={selected ? 'primary' : 'secondary'}
            disabled={disabled}
            onClick={() => onChange(item.value)}
            onKeyDown={(event) => {
              const last = items.length - 1;
              const next =
                event.key === 'Home'
                  ? 0
                  : event.key === 'End'
                    ? last
                    : event.key === 'ArrowRight'
                      ? index === last
                        ? 0
                        : index + 1
                      : event.key === 'ArrowLeft'
                        ? index === 0
                          ? last
                          : index - 1
                        : null;
              if (next === null) return;
              event.preventDefault();
              onChange(items[next].value);
              buttons.current[next]?.focus();
            }}
          >
            {item.label}
          </Button>
        );
      })}
    </div>
  );
}
