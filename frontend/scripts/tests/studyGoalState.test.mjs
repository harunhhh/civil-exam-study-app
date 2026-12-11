import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  goalReducer,
  initialGoalState,
  isGoalDirty,
  goalLength,
} from '../../src/pages/learner/studyGoalState.ts';
const saved = () =>
  goalReducer(initialGoalState, { type: 'loaded', value: '土工を復習する' });
const editable = () => goalReducer(saved(), { type: 'edit' });

test('save failure retains the draft and allows retry without overwriting the last saved value', () => {
  let state = goalReducer(editable(), {
    type: 'change',
    value: '施工管理も復習する',
  });
  state = goalReducer(state, { type: 'saving' });
  state = goalReducer(state, { type: 'saveFailed', error: '接続できません' });
  assert.equal(state.value, '施工管理も復習する');
  assert.equal(state.saved, '土工を復習する');
  assert.equal(state.saving, false);
  assert.ok(isGoalDirty(state));
  state = goalReducer(goalReducer(state, { type: 'saving' }), {
    type: 'saved',
    value: '施工管理も復習する',
  });
  assert.equal(state.error, '');
  assert.equal(isGoalDirty(state), false);
});
test('empty goal can be saved and normalized server response becomes the displayed value', () => {
  let state = goalReducer(editable(), { type: 'change', value: '' });
  assert.ok(isGoalDirty(state));
  state = goalReducer(goalReducer(state, { type: 'saving' }), {
    type: 'saved',
    value: '',
  });
  assert.equal(state.value, '');
  assert.equal(state.saved, '');
  assert.equal(isGoalDirty(state), false);
});
test('load failure cannot turn an unknown server value into an editable empty goal', () => {
  const failed = goalReducer(initialGoalState, {
    type: 'loadFailed',
    error: '読み込み失敗',
  });
  assert.equal(failed.ready, false);
  assert.equal(
    goalReducer(failed, { type: 'change', value: '上書き' }),
    failed,
  );
  const recovered = goalReducer(goalReducer(failed, { type: 'loading' }), {
    type: 'loaded',
    value: '既存の目標',
  });
  assert.equal(recovered.value, '既存の目標');
  assert.equal(recovered.error, '');
});
test('Unicode length matches backend character count without splitting emoji', () => {
  const state = goalReducer(editable(), {
    type: 'change',
    value: '🙂'.repeat(81),
  });
  assert.equal(goalLength(state.value), 80);
  assert.equal(state.value, '🙂'.repeat(80));
});
test('new editor starts empty while loading, and cannot edit during a save', () => {
  const first = goalReducer(editable(), { type: 'saving' });
  assert.equal(goalReducer(first, { type: 'change', value: '変更' }), first);
  assert.equal(initialGoalState.value, '');
  assert.equal(initialGoalState.ready, false);
});

test('registered goal is read-only until edit, cancel restores the saved value', () => {
  const readOnly = saved();
  assert.equal(readOnly.editing, false);
  assert.equal(
    goalReducer(readOnly, { type: 'change', value: '変更' }),
    readOnly,
  );
  const editing = goalReducer(goalReducer(readOnly, { type: 'edit' }), {
    type: 'change',
    value: '変更',
  });
  assert.ok(isGoalDirty(editing));
  const cancelled = goalReducer(editing, { type: 'cancel' });
  assert.equal(cancelled.value, readOnly.saved);
  assert.equal(cancelled.editing, false);
  assert.equal(isGoalDirty(cancelled), false);
});
test('first save switches to read-only, failures stay editable and clearing allows registration', () => {
  let state = goalReducer(initialGoalState, { type: 'loaded', value: '' });
  assert.equal(state.editing, true);
  state = goalReducer(state, { type: 'change', value: '新しい目標' });
  state = goalReducer(goalReducer(state, { type: 'saving' }), {
    type: 'saveFailed',
    error: '通信失敗',
  });
  assert.equal(state.editing, true);
  assert.equal(state.value, '新しい目標');
  state = goalReducer(state, { type: 'saved', value: '新しい目標' });
  assert.equal(state.editing, false);
  state = goalReducer(goalReducer(state, { type: 'edit' }), {
    type: 'change',
    value: '',
  });
  state = goalReducer(state, { type: 'saved', value: '' });
  assert.equal(state.editing, true);
});
