import { useEffect, useReducer, useRef, useState } from 'react';
import { getStudyGoal, saveStudyGoal } from '../../api/studyGoal';
import { Button, Input } from '../../components/ui';
import {
  initialGoalState,
  goalReducer,
  goalLength,
  isGoalDirty,
} from './studyGoalState';

export default function StudyGoalEditor({
  onStateChange,
}: {
  onStateChange: (dirty: boolean, saving: boolean) => void;
}) {
  const [state, dispatch] = useReducer(goalReducer, initialGoalState);
  const [retry, setRetry] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const saving = useRef(false);
  const mounted = useRef(false);
  const dirty = isGoalDirty(state);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    let active = true;
    getStudyGoal()
      .then((value) => {
        if (active) dispatch({ type: 'loaded', value: value.goal });
      })
      .catch((error) => {
        if (active)
          dispatch({
            type: 'loadFailed',
            error:
              error instanceof Error
                ? error.message
                : '中間目標を読み込めませんでした。',
          });
      });
    return () => {
      active = false;
    };
  }, [retry]);
  useEffect(() => {
    onStateChange(dirty, state.saving);
  }, [dirty, state.saving, onStateChange]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty || state.saving) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, state.saving]);
  async function save() {
    if (!state.ready || !state.editing || saving.current || !dirty) return;
    saving.current = true;
    dispatch({ type: 'saving' });
    try {
      const value = await saveStudyGoal(state.value);
      if (mounted.current) dispatch({ type: 'saved', value: value.goal });
    } catch (error) {
      if (mounted.current)
        dispatch({
          type: 'saveFailed',
          error:
            error instanceof Error
              ? error.message
              : '中間目標を保存できませんでした。入力は残っています。',
        });
    } finally {
      saving.current = false;
    }
  }
  return (
    <form
      className="goal-editor"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <label className="visually-hidden" htmlFor="study-goal">
        中間目標を入力
      </label>
      <div className="goal-input-row">
        <Input
          ref={input}
          type="text"
          id="study-goal"
          value={state.value}
          readOnly={!state.editing}
          disabled={!state.ready || state.saving}
          onChange={(event) =>
            dispatch({ type: 'change', value: event.target.value })
          }
          placeholder="例：今週は土工の苦手な問題を復習する"
          aria-describedby={
            state.editing ? 'goal-help goal-status' : 'goal-status'
          }
        />
        <div className="goal-controls">
          {state.ready &&
            (state.editing ? (
              <>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={state.saving || !dirty}
                >
                  {state.saving ? '保存中…' : '保存する'}
                </Button>
                {state.saved && (
                  <Button
                    type="button"
                    disabled={state.saving}
                    onClick={() => {
                      dispatch({ type: 'cancel' });
                      requestAnimationFrame(() => editButton.current?.focus());
                    }}
                  >
                    キャンセル
                  </Button>
                )}
              </>
            ) : (
              <Button
                ref={editButton}
                type="button"
                onClick={() => {
                  dispatch({ type: 'edit' });
                  requestAnimationFrame(() => input.current?.focus());
                }}
              >
                編集する
              </Button>
            ))}
        </div>
      </div>
      {state.editing && (
        <div className="goal-helper">
          <small id="goal-help">
            80文字まで。空欄で保存すると目標を消せます。
          </small>
          <span>{goalLength(state.value)}/80</span>
        </div>
      )}
      {!state.ready && !state.loading && (
        <Button
          type="button"
          onClick={() => {
            dispatch({ type: 'loading' });
            setRetry((value) => value + 1);
          }}
        >
          もう一度読み込む
        </Button>
      )}
      <p
        id="goal-status"
        className="goal-status"
        role={state.error ? 'alert' : 'status'}
      >
        {state.loading
          ? '中間目標を読み込んでいます…'
          : state.saving
            ? '保存しています…'
            : state.error
              ? `${state.error}${state.ready ? ' 入力は残っています。再度保存できます。' : ''}`
              : state.notice || (dirty ? '未保存の変更があります。' : '')}
      </p>
    </form>
  );
}
