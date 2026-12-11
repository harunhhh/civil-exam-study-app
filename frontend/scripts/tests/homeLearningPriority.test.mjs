import assert from 'node:assert/strict';
import { test } from 'node:test';
import React, { Suspense } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { production } from '../ast-test-helpers.mjs';
import {
  fieldChoiceGroups,
  parseFieldChoice,
} from '../../src/components/filterOptions.ts';
const p = production('pages/learner/S02HomePage.tsx');
const ui = {
  Button: production('components/ui/Button.tsx').fn('Button', { React }),
  Field: production('components/ui/Field.tsx').fn('Field', { React }),
  DialogHeader: (props) => React.createElement('h2', null, props.title),
  Select: (props) =>
    React.createElement('select', { value: props.value }, props.children),
};
function renderHome(
  selected = { grade: 2, action: 'field' },
  onResumeQuiz = async () => {},
) {
  const empty = () => null;
  const c = {
    React,
    Suspense,
    useRef: () => ({ current: null }),
    useState: (initial) => [initial?.action ? selected : initial, () => {}],
    usePreviewAccess: () => ({ currentUser: { id: 1, role: 'learner' } }),
    LearnerHeader: empty,
    LocalImage: empty,
    HomeNoticeBox: empty,
    ExamSettingsEditor: ({ afterCountdown }) =>
      React.createElement(
        React.Fragment,
        null,
        React.createElement('p', null, 'countdown-fixture'),
        afterCountdown,
        React.createElement('p', null, 'settings-fixture'),
      ),
    HomeProgressSummary: empty,
    QuestionBrowseLauncher: empty,
    MockExamHomePanel: () => React.createElement('p', null, 'delivery-fixture'),
    QuizOptionFields: empty,
    PublishedMockPicker: empty,
    FilterSelect: empty,
    ResumeSummary: empty,
    ...ui,
    fieldChoiceGroups,
    parseFieldChoice,
  };
  c.actions = p.variable('actions', { React });
  return p.fn(
    'S02HomePage',
    c,
  )({
    getFilters: async () => ({ years: [], fields: [] }),
    onResumeQuiz,
    onStartQuiz: () => {},
    onNoticePractice: () => {},
    onHome: () => {},
    onMyPage: () => {},
    onExit: () => {},
    nextExam: null,
  });
}
test('delivery panel follows countdown before settings and learning controls', () => {
  const html = renderToStaticMarkup(renderHome());
  assert(
    html.indexOf('countdown-fixture') < html.indexOf('delivery-fixture') &&
      html.indexOf('delivery-fixture') < html.indexOf('settings-fixture'),
  );
  assert(
    html.indexOf('settings-fixture') < html.indexOf('id="learning-title"'),
  );
});
test('resume sends the grade of the chosen card without a grade select', async () => {
  let grade;
  const tree = renderHome({ grade: 1, action: 'resume' }, async (value) => {
    grade = value;
  });
  assert.doesNotMatch(renderToStaticMarkup(tree), /再開する級/);
  function find(node) {
    if (!node || typeof node !== 'object') return null;
    if (
      typeof node.props?.onClick === 'function' &&
      node.props.children === '前回の続きから再開する →'
    )
      return node;
    for (const child of React.Children.toArray(node.props?.children)) {
      const result = find(child);
      if (result) return result;
    }
    return null;
  }
  await find(tree).props.onClick();
  assert.equal(grade, 1);
});
