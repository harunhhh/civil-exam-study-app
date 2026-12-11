import { useId, useState } from 'react';
import FilterPopover from './FilterPopover';
import {
  filterOptionGroups,
  type FilterOption,
  type FilterGroup,
} from './filterOptions';
export default function FilterSelect({
  label,
  ariaLabel,
  value,
  onChange,
  options,
  groups = [],
  searchLabel,
  disabled = false,
  disabledReason,
  emptyLabel = '条件に合う年度はありません。',
}: {
  label: string;
  ariaLabel?: string;
  value: string;
  onChange: (value: string) => void;
  options: FilterOption[];
  groups?: FilterGroup[];
  searchLabel?: string;
  disabled?: boolean;
  disabledReason?: string;
  /** 検索で選択肢が見つからないときの文言 */
  emptyLabel?: string;
}) {
  const id = useId();
  const [expanded, setExpanded] = useState<string[]>([]);
  const selectedGroup = groups.find(
    (group) =>
      group.options.length === 1 &&
      group.options[0].value === group.key &&
      group.options[0].value === value,
  );
  const selected = [
    ...options,
    ...groups.flatMap((group) => group.options),
  ].find((option) => option.value === value);
  return (
    <FilterPopover
      label={label}
      ariaLabel={ariaLabel}
      valueLabel={
        selectedGroup?.label ??
        selected?.selectedLabel ??
        selected?.label ??
        '選び直してください'
      }
      disabled={disabled}
      disabledReason={disabledReason}
      searchLabel={searchLabel}
      menuWidth={groups.length ? 720 : 280}
      onOpen={() => setExpanded([])}
    >
      {({ query, close }) => {
        const visible = filterOptionGroups(groups, query);
        const choose = (next: string) => {
          onChange(next);
          close();
        };
        return (
          <div className="classification-options">
            {options.map((option) => (
              <button
                key={option.value}
                type="button"
                className="classification-option"
                aria-pressed={value === option.value}
                onClick={() => choose(option.value)}
              >
                {option.label}
              </button>
            ))}
            {visible.map((group) => {
              if (
                group.options.length === 1 &&
                group.options[0].value === group.key
              ) {
                return (
                  <button
                    key={group.key}
                    type="button"
                    className="classification-option"
                    aria-pressed={value === group.options[0].value}
                    onClick={() => choose(group.options[0].value)}
                  >
                    {group.label}
                  </button>
                );
              }
              const isExpanded =
                Boolean(query.trim()) || expanded.includes(group.key);
              return (
                <div key={group.key} className="classification-branch">
                  <button
                    type="button"
                    className="classification-parent"
                    aria-expanded={isExpanded}
                    aria-controls={`${id}-${group.key}`}
                    onClick={() =>
                      setExpanded((previous) =>
                        previous.includes(group.key)
                          ? previous.filter((key) => key !== group.key)
                          : [...previous, group.key],
                      )
                    }
                  >
                    <span aria-hidden="true">{isExpanded ? '▾' : '▸'}</span>{' '}
                    {group.label}
                  </button>
                  <div
                    id={`${id}-${group.key}`}
                    className="classification-children"
                    hidden={!isExpanded}
                  >
                    {group.options.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        className="classification-option"
                        aria-pressed={value === option.value}
                        onClick={() => choose(option.value)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
            {groups.length > 0 && visible.length === 0 && (
              <p className="classification-empty" role="status">
                {emptyLabel}
              </p>
            )}
          </div>
        );
      }}
    </FilterPopover>
  );
}
