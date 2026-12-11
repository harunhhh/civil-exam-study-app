import './ui.css';
import { Children, isValidElement, type ReactNode } from 'react';
import FilterPopover from '../FilterPopover';
import { filterOptionGroups } from '../filterOptions';

function textOf(node: ReactNode): string {
  return Children.toArray(node)
    .map((item) =>
      isValidElement<{ children?: ReactNode }>(item)
        ? textOf(item.props.children)
        : String(item),
    )
    .join('');
}
function optionsOf(
  children: ReactNode,
  inheritedDisabled = false,
): { value: string; label: string; disabled?: boolean }[] {
  return Children.toArray(children).flatMap((child) => {
    if (
      !isValidElement<{
        value?: string | number;
        children?: ReactNode;
        disabled?: boolean;
        hidden?: boolean;
      }>(child)
    )
      return [];
    if (child.props.hidden) return [];
    const disabled = inheritedDisabled || Boolean(child.props.disabled);
    if (child.type === 'option')
      return [
        {
          value: String(child.props.value ?? textOf(child.props.children)),
          label: textOf(child.props.children),
          ...(disabled ? { disabled: true } : {}),
        },
      ];
    return optionsOf(child.props.children, disabled);
  });
}
/** The native fallback keeps callers outside the question workspace unchanged. */
export type SelectProps = {
  label: string;
  /** Optional form association. Only enabled, valid selected options are submitted. */
  name?: string;
  form?: string;
  title?: string;
  disabledReason?: string;
  value: string | number;
  onValueChange: (value: string) => void;
  children: ReactNode;
  disabled?: boolean;
  /** Defaults to search only when more than five visible options exist. */
  searchable?: boolean;
  native?: boolean;
  unstyled?: boolean;
  'aria-label'?: string;
};

export function Select({
  label,
  name,
  form,
  title,
  disabledReason,
  value,
  onValueChange,
  children,
  disabled,
  searchable,
  native = false,
  unstyled = false,
  'aria-label': ariaLabel,
}: SelectProps) {
  if (native)
    return (
      <select
        className={unstyled ? undefined : 'ui-select-native'}
        name={name}
        form={form}
        title={title ?? (disabled ? disabledReason : undefined)}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        disabled={disabled}
        aria-label={ariaLabel}
      >
        {children}
      </select>
    );
  const options = optionsOf(children);
  const showSearch = searchable ?? options.length > 5;
  const selected = options.find((option) => option.value === String(value));
  return (
    <div className={unstyled ? 'workspace-select' : 'ui-select'}>
      <FilterPopover
        label={label}
        ariaLabel={ariaLabel ?? label}
        valueLabel={
          options.find((option) => option.value === String(value))?.label ??
          '選び直してください'
        }
        disabled={disabled}
        title={title}
        disabledReason={disabledReason ?? title}
        searchLabel={showSearch ? `${label}を検索` : undefined}
        menuWidth={360}
      >
        {({ query, close }) => {
          const visible =
            filterOptionGroups(
              [{ key: 'options', label: '', options }],
              showSearch ? query : '',
            )[0]?.options ?? [];
          return (
            <div className="classification-options">
              {visible.map((option) => (
                <button
                  type="button"
                  key={option.value}
                  disabled={
                    disabled ||
                    options.find((item) => item.value === option.value)
                      ?.disabled
                  }
                  className="classification-option"
                  aria-pressed={String(value) === option.value}
                  onClick={() => {
                    onValueChange(option.value);
                    close();
                  }}
                >
                  {option.label}
                </button>
              ))}
              {!visible.length && (
                <p role="status">該当する選択肢はありません。</p>
              )}
            </div>
          );
        }}
      </FilterPopover>
      {name && (
        <input
          type="hidden"
          name={name}
          form={form}
          value={selected?.value ?? ''}
          disabled={disabled || !selected || selected.disabled}
          readOnly
        />
      )}
    </div>
  );
}
