import type { ReactNode } from 'react';
import HomePanelToggle from './HomePanelToggle';
import { useEffect, useRef, useState } from 'react';
import {
  getLearnerExamSettings,
  getSelectableExamDates,
  saveLearnerExamSettings,
  type ExamSettingsDraft,
  type LearnerExamDate,
  type LearnerExamSettings,
  type TargetGrade,
} from '../api/learnerExamSettings';
import { useHistoryLeave } from '../navigation/usePageRoute';
import '../styles/exam-settings.css';
import { Button, DialogHeader, Field, Select } from './ui';
import SelectedExamCountdowns from './SelectedExamCountdowns';
import FloatingNotice from './FloatingNotice';
import { formatExamDate } from '../utils/datetime.ts';
import { examGradeLabel } from '../utils/examGrade.ts';

const gradeLabel = (grade: TargetGrade) =>
  grade === 'both' ? '1級・2級の両方' : grade ? `${grade}級` : '未選択';

export default function ExamSettingsEditor({
  loadExamOptions = getSelectableExamDates,
  afterCountdown,
}: {
  // テストや呼び出し元で候補取得を差し替えられる。通常は学習者用APIを使う。
  loadExamOptions?: () => Promise<LearnerExamDate[]>;
  afterCountdown?: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const [saved, setSaved] = useState<LearnerExamSettings | null>(null);
  const [draft, setDraft] = useState<ExamSettingsDraft | null>(null);
  const [options, setOptions] = useState<LearnerExamDate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState(0);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const working = useRef(false);
  const mounted = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const dirty = Boolean(
    saved &&
    draft &&
    (saved.target_grade !== draft.target_grade ||
      saved.is_studying !== draft.is_studying ||
      [...saved.selected_exam_date_ids].sort((a, b) => a - b).join(',') !==
        [...draft.selected_exam_date_ids].sort((a, b) => a - b).join(',')),
  );
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    let active = true;
    Promise.all([getLearnerExamSettings(), loadExamOptions()])
      .then(([settings, dates]) => {
        if (!active) return;
        setSaved(settings);
        setOptions(dates);
        setError('');
      })
      .catch((e) => {
        if (active)
          setError(
            e instanceof Error
              ? e.message
              : '受験・学習の設定を読み込めませんでした。',
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadExamOptions, retry]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty || working.current) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  useHistoryLeave((proceed) => {
    if (working.current) return;
    if (
      !dirty ||
      window.confirm('受験・学習の設定の未保存の変更を破棄して移動しますか？')
    ) {
      dialog.current?.close();
      proceed();
    }
  }, editing);
  const configured =
    saved &&
    (saved.target_grade !== null ||
      !saved.is_studying ||
      saved.selected_exam_date_ids.length > 0);
  const allOptions = new Map(options.map((exam) => [exam.exam_date_id, exam]));
  for (const exam of saved?.selected_exam_dates ?? []) {
    if (!allOptions.has(exam.exam_date_id))
      allOptions.set(exam.exam_date_id, exam);
  }
  const dates = [...allOptions.values()].sort(
    (a, b) =>
      a.exam_date.localeCompare(b.exam_date) || a.exam_date_id - b.exam_date_id,
  );
  async function save() {
    if (!saved || !draft || working.current) return;
    working.current = true;
    setSaving(true);
    setError('');
    try {
      const result = await saveLearnerExamSettings(draft);
      if (mounted.current) {
        setSaved(result);
        setDraft(null);
        setNotice('受験・学習の設定を保存しました。');
        dialog.current?.close();
      }
    } catch (e) {
      if (mounted.current)
        setError(
          `${e instanceof Error ? e.message : '設定を保存できませんでした。'} 入力は残っています。再度保存できます。`,
        );
    } finally {
      working.current = false;
      if (mounted.current) setSaving(false);
    }
  }
  function cancel() {
    if (working.current) return;
    dialog.current?.close();
    setDraft(null);
    setError('');
  }
  return (
    <section
      className="exam-settings-panel"
      aria-labelledby="exam-settings-title"
    >
      {saved && <SelectedExamCountdowns exams={saved.selected_exam_dates} />}
      {afterCountdown}
      <div className="exam-settings-heading">
        <h2 id="exam-settings-title">
          <HomePanelToggle
            expanded={expanded}
            controls="exam-settings-body"
            onToggle={() => setExpanded((value) => !value)}
          >
            受験・学習の設定
          </HomePanelToggle>
        </h2>
        {saved && !loading && (
          <button
            type="button"
            className="mypage-back"
            onClick={() => {
              setExpanded(true);
              setDraft({
                target_grade: saved.target_grade,
                is_studying: saved.is_studying,
                selected_exam_date_ids: [...saved.selected_exam_date_ids],
              });
              setNotice('');
              setError('');
              setEditing(true);
              dialog.current?.showModal();
            }}
          >
            {configured ? '編集する' : '設定する'}
          </button>
        )}
      </div>
      <div id="exam-settings-body" hidden={!expanded}>
        {loading ? (
          <p role="status">受験・学習の設定を読み込んでいます…</p>
        ) : saved ? (
          <>
            <dl className="exam-settings-summary">
              <div>
                <dt>受ける級</dt>
                <dd>{gradeLabel(saved.target_grade)}</dd>
              </div>
              <div>
                <dt>学習状況</dt>
                <dd>{saved.is_studying ? '学習中' : '学習中ではない'}</dd>
              </div>
              <div>
                <dt>選択した試験日</dt>
                <dd>
                  {saved.selected_exam_dates.length ? (
                    <ul>
                      {saved.selected_exam_dates.map((exam) => (
                        <li key={exam.exam_date_id}>
                          {exam.name}（{examGradeLabel(exam.grade)}）{' '}
                          <time dateTime={exam.exam_date}>
                            {formatExamDate(exam.exam_date)}
                          </time>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    '未選択'
                  )}
                </dd>
              </div>
            </dl>
          </>
        ) : (
          <div role="alert">
            <p>{error}</p>
            <button
              type="button"
              className="mypage-back"
              onClick={() => {
                setLoading(true);
                setError('');
                setRetry((n) => n + 1);
              }}
            >
              再読み込み
            </button>
          </div>
        )}
        {/* 保存の結果は、ほかの画面と同じく画面の上に出す（3 秒で消える） */}
        <FloatingNotice message={notice} onDismiss={() => setNotice('')} />
      </div>
      <dialog
        ref={dialog}
        className="learning-dialog exam-settings-dialog"
        aria-labelledby="exam-settings-dialog-title"
        onClose={() => setEditing(false)}
        onCancel={(event) => {
          if (working.current) {
            event.preventDefault();
            return;
          }
          if (dirty && !window.confirm('未保存の変更を破棄しますか？'))
            event.preventDefault();
          else {
            setDraft(null);
            setError('');
          }
        }}
      >
        <DialogHeader
          titleId="exam-settings-dialog-title"
          title="受験・学習の設定を変更"
          onClose={cancel}
        />
        {draft && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <fieldset disabled={saving} className="exam-settings-fields">
              <Field as="div">
                受ける級
                <Select
                  label="受ける級"
                  value={draft.target_grade ?? ''}
                  disabled={saving}
                  onValueChange={(value) =>
                    setDraft({
                      ...draft,
                      target_grade: (value || null) as TargetGrade,
                    })
                  }
                >
                  <option value="">未選択</option>
                  <option value="1">1級</option>
                  <option value="2">2級</option>
                  <option value="both">1級・2級の両方</option>
                </Select>
              </Field>
              <label className="exam-settings-check">
                <input
                  type="checkbox"
                  checked={draft.is_studying}
                  onChange={(event) =>
                    setDraft({ ...draft, is_studying: event.target.checked })
                  }
                />
                学習中
              </label>
              <p className="exam-settings-help">
                試験を受けることが決まっている場合は「学習中」にチェックしてください。
              </p>
              <fieldset className="exam-settings-dates">
                <legend>受ける試験日（複数選択可）</legend>
                {dates.length ? (
                  <>
                    <p className="exam-settings-help">
                      いくつでも選べます。受ける級を変えても、選択した試験日は残ります。
                    </p>
                    {dates.map((exam) => (
                      <label
                        key={exam.exam_date_id}
                        className="exam-settings-check"
                      >
                        <input
                          type="checkbox"
                          checked={draft.selected_exam_date_ids.includes(
                            exam.exam_date_id,
                          )}
                          onChange={(event) =>
                            setDraft({
                              ...draft,
                              selected_exam_date_ids: event.target.checked
                                ? [
                                    ...draft.selected_exam_date_ids,
                                    exam.exam_date_id,
                                  ]
                                : draft.selected_exam_date_ids.filter(
                                    (id) => id !== exam.exam_date_id,
                                  ),
                            })
                          }
                        />
                        <span>
                          {exam.name}（{examGradeLabel(exam.grade)}）
                          <time dateTime={exam.exam_date}>
                            {formatExamDate(exam.exam_date)}
                          </time>
                        </span>
                      </label>
                    ))}
                  </>
                ) : (
                  <p>選択できる試験日はまだ登録されていません。</p>
                )}
              </fieldset>
            </fieldset>
            {error && <p role="alert">{error}</p>}
            <p role="status">
              {saving
                ? '保存しています…'
                : dirty
                  ? '未保存の変更があります。'
                  : ''}
            </p>
            <div className="exam-settings-actions">
              <Button
                type="submit"
                variant="primary"
                disabled={saving || Boolean(configured && !dirty)}
              >
                {saving ? '保存中…' : '保存する'}
              </Button>
              <Button type="button" disabled={saving} onClick={cancel}>
                キャンセル
              </Button>
            </div>
          </form>
        )}
      </dialog>
    </section>
  );
}
