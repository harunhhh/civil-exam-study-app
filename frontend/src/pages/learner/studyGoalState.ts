export type GoalState = {
  value: string;
  saved: string;
  ready: boolean;
  editing: boolean;
  loading: boolean;
  saving: boolean;
  error: string;
  notice: string;
};
export const initialGoalState: GoalState = {
  value: '',
  saved: '',
  ready: false,
  editing: false,
  loading: true,
  saving: false,
  error: '',
  notice: '',
};
export type GoalAction =
  | { type: 'loading' }
  | { type: 'loaded'; value: string }
  | { type: 'loadFailed'; error: string }
  | { type: 'edit' }
  | { type: 'cancel' }
  | { type: 'change'; value: string }
  | { type: 'saving' }
  | { type: 'saved'; value: string }
  | { type: 'saveFailed'; error: string };
export const goalLength = (value: string) => Array.from(value).length;
export const isGoalDirty = (state: GoalState) =>
  state.ready && state.value !== state.saved;
export function goalReducer(state: GoalState, action: GoalAction): GoalState {
  switch (action.type) {
    case 'loading':
      return { ...initialGoalState };
    case 'loaded':
      return {
        ...initialGoalState,
        value: action.value,
        saved: action.value,
        ready: true,
        editing: !action.value,
        loading: false,
      };
    case 'loadFailed':
      return { ...state, loading: false, ready: false, error: action.error };
    case 'edit':
      return state.ready && !state.saving
        ? { ...state, editing: true, notice: '', error: '' }
        : state;
    case 'cancel':
      return state.ready && !state.saving
        ? {
            ...state,
            value: state.saved,
            editing: !state.saved,
            error: '',
            notice: '',
          }
        : state;
    case 'change':
      return state.ready && state.editing && !state.saving
        ? {
            ...state,
            value: Array.from(action.value).slice(0, 80).join(''),
            error: '',
            notice: '',
          }
        : state;
    case 'saving':
      return { ...state, saving: true, error: '', notice: '' };
    case 'saved':
      return {
        ...state,
        value: action.value,
        saved: action.value,
        saving: false,
        editing: !action.value,
        error: '',
        notice: '中間目標を保存しました。',
      };
    case 'saveFailed':
      return { ...state, saving: false, error: action.error };
  }
}
