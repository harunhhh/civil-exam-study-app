import type { ComponentProps } from 'react';
import ExistingFilterSelect from '../FilterSelect';
import ClassificationFilter from '../ClassificationFilter';
import './ui.css';
export function FilterSelect(
  props: ComponentProps<typeof ExistingFilterSelect>,
) {
  return (
    <div className="ui-filter-select">
      <ExistingFilterSelect {...props} />
    </div>
  );
}
export function ClassificationPicker(
  props: ComponentProps<typeof ClassificationFilter>,
) {
  return (
    <div className="ui-classification-picker">
      <ClassificationFilter {...props} />
    </div>
  );
}
