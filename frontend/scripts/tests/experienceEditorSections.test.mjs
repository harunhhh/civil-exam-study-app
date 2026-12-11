import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  editorTabs,
  sectionTab,
  documentTab,
  nextEditorTab,
  selectedEditorSection,
} from '../../src/experience/editorSections.ts';
import { paperTemplate } from '../../src/experience/paperTemplate.ts';
import { production } from '../ast-test-helpers.mjs';

test('all document fields and eleven template sections belong to exactly one editor tab', () => {
  const draft = paperTemplate();
  assert.deepEqual(
    editorTabs.map((tab) => tab.label),
    ['問題文', '工事概要', '設問1', '設問2'],
  );
  assert.deepEqual(
    editorTabs.map(
      (tab) =>
        draft.sections.filter((section) => sectionTab(section) === tab.id)
          .length,
    ),
    [0, 7, 2, 2],
  );
  assert.deepEqual(
    editorTabs.map(
      (tab) =>
        Object.keys(draft.document).filter((key) => documentTab(key) === tab.id)
          .length,
    ),
    [2, 2, 2, 2],
  );
  assert.equal(sectionTab({ group: null }), 'problem');
  assert.equal(sectionTab({}), 'problem');
});
test('keyboard tab navigation wraps and supports Home and End', () => {
  assert.equal(nextEditorTab('problem', 'ArrowLeft'), 'question2');
  assert.equal(nextEditorTab('question2', 'ArrowRight'), 'problem');
  assert.equal(nextEditorTab('question1', 'Home'), 'problem');
  assert.equal(nextEditorTab('overview', 'End'), 'question2');
  assert.equal(nextEditorTab('overview', 'Tab'), null);
});
test('validation opens the tab containing an invalid hidden field without saving', async () => {
  const p = production('pages/admin/A11ExperienceFormatsPage.tsx');
  const draft = paperTemplate();
  draft.title = 'fixture';
  draft.sections[10].label = '';
  let selected,
    chosen,
    saved = false;
  await p.fn('save', {
    working: { current: false },
    draft,
    sectionTab,
    setActiveTab: (value) => {
      selected = value;
    },
    setSelectedByTab: (update) => {
      chosen = update({});
    },
    setNotice: () => {},
    saveExperienceFormat: () => {
      saved = true;
    },
  })();
  assert.equal(selected, 'question2');
  assert.equal(chosen.question2, 10);
  assert.equal(saved, false);
});
test('saving from a tab submits all document fields and original section ordering', async () => {
  const p = production('pages/admin/A11ExperienceFormatsPage.tsx');
  const draft = paperTemplate();
  draft.title = 'fixture';
  draft.sections[8].hint = 'edited in question1';
  const expected = globalThis.structuredClone(draft);
  let submitted;
  await p.fn('save', {
    working: { current: false },
    draft,
    editingId: 7,
    setSaving: () => {},
    setNotice: () => {},
    setReload: () => {},
    reset: () => {},
    saveExperienceFormat: async (value, id) => {
      submitted = { value: globalThis.structuredClone(value), id };
    },
  })();
  assert.equal(submitted.id, 7);
  assert.deepEqual(submitted.value, expected);
  assert.equal(submitted.value.sections.length, 11);
});

test('item selection retains original answer indices across groups and description switches', () => {
  const draft = paperTemplate();
  const before = globalThis.structuredClone(draft.sections);
  assert.equal(selectedEditorSection(draft.sections, 'overview'), 0);
  assert.equal(selectedEditorSection(draft.sections, 'question1'), 7);
  assert.equal(selectedEditorSection(draft.sections, 'question2'), 9);
  assert.equal(selectedEditorSection(draft.sections, 'question1', 8), 8);
  assert.equal(selectedEditorSection(draft.sections, 'question1', null), null);
  assert.equal(selectedEditorSection(draft.sections, 'overview', 8), 0);
  assert.equal(selectedEditorSection([], 'overview', 7), null);
  assert.deepEqual(draft.sections, before);
});

test('removing an earlier item keeps selection on the same item in another group', () => {
  const p = production('pages/admin/A11ExperienceFormatsPage.tsx');
  let draft = paperTemplate();
  let selection = { overview: 0, question1: 7, question2: 10, problem: null };
  const selectedLabel = draft.sections[7].label;
  p.fn('removeSection', {
    setDraft: (update) => {
      draft = update(draft);
    },
    setSelectedByTab: (update) => {
      selection = update(selection);
    },
  })(0);
  assert.equal(draft.sections[selection.question1].label, selectedLabel);
  assert.equal(selection.question1, 6);
  assert.equal(selection.question2, 9);
  assert.equal(selection.overview, undefined);
  assert.equal(selection.problem, null);
});
