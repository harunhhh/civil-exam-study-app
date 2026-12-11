import React from 'react';
import { production } from './ast-test-helpers.mjs';
import { filterOptionGroups } from '../src/components/filterOptions.ts';

// Open only the menu in SSR; positioning is exercised in the browser fixture.
const selectPage = production('components/ui/Select.tsx');
const selectContext = {
  React,
  Children: React.Children,
  isValidElement: React.isValidElement,
  filterOptionGroups,
  FilterPopover: ({ label, valueLabel, children }) =>
    React.createElement(
      'section',
      { 'aria-label': label },
      React.createElement('span', null, valueLabel),
      children({ query: '', close() {} }),
    ),
};
selectContext.textOf = selectPage.fn('textOf', selectContext);
selectContext.optionsOf = selectPage.fn('optionsOf', selectContext);
export const controls = {
  Button: production('components/ui/Button.tsx').fn('Button', { React }),
  Input: production('components/ui/Input.tsx').fn('Input', { React }),
  Field: production('components/ui/Field.tsx').fn('Field', { React }),
  Select: selectPage.fn('Select', selectContext),
};
controls.SearchInput = production('components/ui/Input.tsx').fn('SearchInput', {
  React,
  Input: controls.Input,
});
