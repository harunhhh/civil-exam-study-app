import assert from 'node:assert/strict';
import { test } from 'node:test';
import { production } from '../ast-test-helpers.mjs';
import { ApiError } from '../../src/api/client.ts';

const page = production('pages/learner/MockExamPracticePage.tsx');

function fixture() {
  let resolve, reject;
  const pending = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  const current = { version: 1, answers: {}, finished_at: null };
  const context = {
    ApiError,
    saveConflict: { current: false },
    attemptRef: { current },
    answersRef: { current: { 0: { 1: 'submitted' } } },
    working: { current: false },
    mounted: { current: true },
    busy: false,
    saving: false,
    setSaving(value) {
      context.saving = value;
    },
    setBusy(value) {
      context.busy = value;
    },
    setError(value) {
      context.error = value;
    },
    apply(value) {
      context.attemptRef.current = value;
      context.answersRef.current = value.answers;
      context.applied = true;
    },
    setAttempt() {},
    saveMockAttempt: () => pending,
  };
  const persist = page.evaluate(
    page.declaration('persist').initializer.arguments[0],
    context,
  );
  return { context, persist, resolve, reject };
}

test('autosave marks controls busy until the response arrives', async () => {
  const { context, persist, resolve } = fixture();
  const saving = persist();
  assert.equal(context.working.current, true);
  assert.equal(
    context.saving,
    true,
    'submit must not remain enabled during autosave',
  );
  resolve({ version: 2, answers: context.answersRef.current });
  assert.equal(context.busy, false, 'autosave must allow continued typing');
  await saving;
  assert.equal(context.busy, false);
  assert.equal(context.working.current, false);
  assert.equal(context.saving, false);
});

test('editing while autosave is pending retains the newer input', async () => {
  const { context, persist, resolve } = fixture();
  const submitted = context.answersRef.current;
  const saving = persist();
  const newer = { 0: { 1: 'newer input' } };
  context.answersRef.current = newer;
  resolve({ version: 2, answers: submitted });
  await saving;
  assert.equal(context.answersRef.current, newer);
  assert.equal(context.attemptRef.current.version, 2);
  assert.equal(context.applied, undefined);
  assert.equal(context.busy, false);
});

test('failed autosave releases busy controls and retains input for retry', async () => {
  const { context, persist, reject } = fixture();
  const input = context.answersRef.current;
  const saving = persist();
  assert.equal(context.saving, true);
  reject(new Error('temporary save failure'));
  await saving;
  assert.equal(context.busy, false);
  assert.equal(context.working.current, false);
  assert.equal(context.answersRef.current, input);
  assert.equal(context.error, 'temporary save failure');
  assert.equal(context.saving, false);
});

test('manual submission also stays busy until it finishes', async () => {
  const { context, persist, resolve } = fixture();
  const saving = persist(true);
  assert.equal(context.busy, true);
  resolve({ version: 2, finished_at: '2026-11-04T00:00:00Z', answers: {} });
  await saving;
  assert.equal(context.applied, true);
  assert.equal(context.busy, false);
});

test('409 stops repeated saves and submission without discarding input', async () => {
  const { context, persist, reject } = fixture();
  const input = context.answersRef.current;
  let calls = 0;
  const originalSave = context.saveMockAttempt;
  context.saveMockAttempt = (...args) => {
    calls++;
    return originalSave(...args);
  };
  const saving = persist();
  reject(new ApiError(409, 'conflict'));
  await saving;
  for (let i = 0; i < 5; i++) await persist();
  await persist(true);
  assert.equal(calls, 1);
  assert.equal(context.answersRef.current, input);
  assert.equal(context.saveConflict.current, true);
  assert.equal(context.error, 'conflict');
  assert.equal(context.working.current, false);
  assert.equal(context.saving, false);
});

test('network failures can retry and loading a fresh attempt clears conflict', async () => {
  const { context, persist, reject } = fixture();
  const saving = persist();
  reject(new ApiError(0, 'offline'));
  await saving;
  assert.equal(context.saveConflict.current, false);
  let calls = 0;
  context.saveMockAttempt = async () => {
    calls++;
    return { version: 2, answers: context.answersRef.current };
  };
  await persist();
  assert.equal(calls, 1);
  const fresh = { version: 3, answers: { 0: { 1: 'fresh' } } };
  context.saveConflict.current = true;
  Object.assign(context, {
    setAttempt() {},
    setAnswers() {},
    setDirty() {},
    dirtyRef: { current: true },
  });
  page.fn('apply', context)(fresh);
  assert.equal(context.saveConflict.current, false);
  assert.equal(context.answersRef.current, fresh.answers);
});

test('only save controls lock during autosave; answer inputs remain editable', () => {
  const controls = page.nodes.filter(
    (node) =>
      page.ts.isJsxOpeningElement(node) ||
      page.ts.isJsxSelfClosingElement(node),
  );
  const disabled = (node) =>
    node.attributes.properties
      .find((attribute) => attribute.name?.getText(page.source) === 'disabled')
      ?.initializer?.expression?.getText(page.source);
  const buttons = controls.filter((node) =>
    ['button', 'Button'].includes(node.tagName.getText(page.source)),
  );
  assert.equal(buttons.filter((node) => disabled(node) === 'saving').length, 4);
  const inputs = controls.filter((node) =>
    ['QuizAnswerField', 'SharedChoiceAnswer', 'AutoTextarea'].includes(
      node.tagName.getText(page.source),
    ),
  );
  assert.equal(inputs.length, 4);
  for (const input of inputs) {
    const condition =
      disabled(input) === 'answerDisabled'
        ? page.declaration('answerDisabled').initializer.getText(page.source)
        : disabled(input);
    assert.match(condition, /busy/);
    assert.doesNotMatch(condition, /saving/);
  }
});
