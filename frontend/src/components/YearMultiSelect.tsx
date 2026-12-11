import { useId, useState } from 'react';
import FilterPopover from './FilterPopover';
import { filterOptionGroups, groupFilterYears } from './filterOptions';
import { formatEraYear } from '../utils/era';

export default function YearMultiSelect({
  years,
  selectedYears,
  onChange,
  label = '年度',
  emptySelectionLabel = 'すべての年度（全年度から出題）',
  disabled = false,
}: {
  years: number[];
  selectedYears: number[];
  onChange: (years: number[]) => void;
  label?: string;
  emptySelectionLabel?: string;
  disabled?: boolean;
}) {
  const id = useId();
  // 年度を降順（新しい順）に整列
  const sortedYears = [...new Set(years)]
    .filter((y) => Number.isInteger(y) && y > 0)
    .sort((a, b) => b - a);
  const groups = groupFilterYears(sortedYears);
  const [expanded, setExpanded] = useState<string[]>([]);

  const validSelected = selectedYears
    .filter((y) => sortedYears.includes(y))
    .sort((a, b) => b - a);

  const valueLabel =
    validSelected.length === 0
      ? emptySelectionLabel
      : validSelected.length === 1
        ? formatEraYear(validSelected[0])
        : `${formatEraYear(validSelected[0])} ほか${validSelected.length - 1}件（${validSelected.length}年度選択中）`;

  function toggleYear(year: number) {
    if (disabled) return;
    if (selectedYears.includes(year)) {
      onChange(selectedYears.filter((y) => y !== year));
    } else {
      onChange([...selectedYears, year].sort((a, b) => b - a));
    }
  }

  function selectRecent(count: number) {
    if (disabled) return;
    const recent = sortedYears.slice(0, count);
    onChange(recent);
  }

  function selectAll() {
    if (disabled) return;
    onChange([...sortedYears]);
  }

  function clearAll() {
    if (disabled) return;
    onChange([]);
  }

  const isRecentSelected = (count: number) => {
    const recent = sortedYears.slice(0, count);
    return (
      recent.length > 0 &&
      validSelected.length === recent.length &&
      recent.every((y) => validSelected.includes(y))
    );
  };

  return (
    <div className="ui-filter-select">
      <FilterPopover
        label={label}
        valueLabel={valueLabel}
        disabled={disabled}
        searchLabel="年度・西暦で検索"
        menuWidth={720}
        onOpen={() => setExpanded([])}
      >
        {({ query, close }) => {
          const visible = filterOptionGroups(groups, query);
          return (
            <div className="classification-options">
              <button
                type="button"
                className="classification-option"
                aria-pressed={validSelected.length === 0}
                onClick={clearAll}
              >
                ーーー
              </button>
              <button
                type="button"
                className="classification-option"
                aria-pressed={
                  sortedYears.length > 0 &&
                  validSelected.length === sortedYears.length
                }
                disabled={disabled || sortedYears.length === 0}
                onClick={selectAll}
              >
                すべての年度（全選択）
              </button>
              <div className="classification-shortcuts">
                <button
                  type="button"
                  className="classification-option"
                  aria-pressed={isRecentSelected(3)}
                  disabled={disabled || sortedYears.length === 0}
                  onClick={() => selectRecent(3)}
                >
                  過去3年分
                </button>
                <button
                  type="button"
                  className="classification-option"
                  aria-pressed={isRecentSelected(5)}
                  disabled={disabled || sortedYears.length === 0}
                  onClick={() => selectRecent(5)}
                >
                  過去5年分
                </button>
                <button
                  type="button"
                  className="classification-option"
                  disabled={disabled || validSelected.length === 0}
                  onClick={clearAll}
                >
                  クリア
                </button>
              </div>
              {visible.map((group) => {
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
                      {group.options.map((option) => {
                        const yearNum = Number(option.value);
                        const isSelected = validSelected.includes(yearNum);
                        return (
                          <button
                            key={option.value}
                            type="button"
                            className="classification-option"
                            aria-pressed={isSelected}
                            onClick={() => toggleYear(yearNum)}
                          >
                            {option.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              <div className="filter-confirm-actions">
                <button
                  type="button"
                  className="ui-button ui-button--primary"
                  onClick={close}
                >
                  この年度で確定
                </button>
              </div>
              {groups.length > 0 && visible.length === 0 && (
                <p className="classification-empty" role="status">
                  条件に合う年度はありません。
                </p>
              )}
            </div>
          );
        }}
      </FilterPopover>
    </div>
  );
}
