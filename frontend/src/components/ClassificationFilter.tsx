import { useId, useState } from 'react';
import FilterPopover from './FilterPopover';
import {
  classificationBranches,
  classificationLabel,
  type ClassificationField,
  type ClassificationSubfield,
  type ClassificationValue,
} from './classificationFilterModel';
export default function ClassificationFilter({
  fields,
  subfields,
  value,
  onChange,
  disabled = false,
  mode = 'filter',
}: {
  fields: ClassificationField[];
  subfields: ClassificationSubfield[];
  value: ClassificationValue;
  onChange: (value: ClassificationValue) => void;
  disabled?: boolean;
  mode?: 'filter' | 'edit';
}) {
  const id = useId();
  const [expanded, setExpanded] = useState<number[]>([]);
  return (
    <FilterPopover
      label="分類"
      ariaLabel={mode === 'edit' ? '分類を設定' : undefined}
      valueLabel={
        mode === 'edit' &&
        value.field !== 'unclassified' &&
        value.subfield === 'all'
          ? (fields.find((field) => String(field.id) === value.field)?.name ??
            classificationLabel(value, fields, subfields))
          : classificationLabel(value, fields, subfields)
      }
      disabled={disabled}
      searchLabel="分類名で検索"
      onOpen={() => setExpanded([])}
    >
      {({ query, close }) => {
        const branches = classificationBranches(fields, subfields, query);
        function choose(next: ClassificationValue) {
          onChange(next);
          close();
        }
        return (
          <div className="classification-options">
            <div className="classification-shortcuts">
              {mode === 'edit' ? (
                <button
                  type="button"
                  className="classification-option"
                  aria-pressed={value.field === 'unclassified'}
                  onClick={() =>
                    choose({ field: 'unclassified', subfield: 'all' })
                  }
                >
                  未分類にする
                </button>
              ) : (
                <>
                  {' '}
                  <button
                    type="button"
                    className="classification-option"
                    onClick={() => choose({ field: '', subfield: '' })}
                  >
                    条件を指定しない（ーーー）
                  </button>
                  <button
                    type="button"
                    className="classification-option"
                    onClick={() => choose({ field: 'all', subfield: 'all' })}
                  >
                    すべての分類
                  </button>
                  <button
                    type="button"
                    className="classification-option"
                    onClick={() =>
                      choose({ field: 'unclassified', subfield: '' })
                    }
                  >
                    未分類（大分類なし）
                  </button>
                  <button
                    type="button"
                    className="classification-option"
                    onClick={() =>
                      choose({ field: 'all', subfield: 'unclassified' })
                    }
                  >
                    小分類未設定（すべての大分類）
                  </button>
                </>
              )}
            </div>
            {branches.map((field) => {
              const isExpanded =
                Boolean(query.trim()) || expanded.includes(field.id);
              return (
                <div key={field.id} className="classification-branch">
                  <button
                    type="button"
                    className="classification-parent"
                    aria-expanded={isExpanded}
                    aria-controls={`${id}-field-${field.id}`}
                    onClick={() =>
                      setExpanded((previous) =>
                        previous.includes(field.id)
                          ? previous.filter((item) => item !== field.id)
                          : [...previous, field.id],
                      )
                    }
                  >
                    <span aria-hidden="true">{isExpanded ? '▾' : '▸'}</span>{' '}
                    {field.name}
                  </button>
                  <div
                    id={`${id}-field-${field.id}`}
                    hidden={!isExpanded}
                    className="classification-children"
                  >
                    <button
                      type="button"
                      className="classification-option"
                      aria-pressed={
                        value.field === String(field.id) &&
                        (!value.subfield || value.subfield === 'all')
                      }
                      onClick={() =>
                        choose({ field: String(field.id), subfield: 'all' })
                      }
                    >
                      {mode === 'edit'
                        ? `${field.name}（小分類なし）`
                        : `${field.name}すべて`}
                    </button>
                    {field.children.map((child) => (
                      <button
                        type="button"
                        className="classification-option"
                        key={child.id}
                        aria-pressed={
                          value.field === String(field.id) &&
                          value.subfield === String(child.id)
                        }
                        onClick={() =>
                          choose({
                            field: String(field.id),
                            subfield: String(child.id),
                          })
                        }
                      >
                        {child.name}
                      </button>
                    ))}
                    {mode === 'filter' && (
                      <button
                        type="button"
                        className="classification-option"
                        aria-pressed={
                          value.field === String(field.id) &&
                          value.subfield === 'unclassified'
                        }
                        onClick={() =>
                          choose({
                            field: String(field.id),
                            subfield: 'unclassified',
                          })
                        }
                      >
                        {field.name}の小分類未設定
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {!branches.length && (
              <p className="classification-empty" role="status">
                {query.trim()
                  ? '条件に合う分類はありません。'
                  : '登録されている分類はありません。'}
              </p>
            )}
          </div>
        );
      }}
    </FilterPopover>
  );
}
