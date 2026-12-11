import { useHistoryLeave } from '../../navigation/usePageRoute';
import { useEffect, useRef, useState } from 'react';
import {
  getExamDates,
  saveExamDate,
  deleteExamDate,
} from '../../api/examDates';
import LearnerHeader from '../../components/LearnerHeader';
import FloatingNotice from '../../components/FloatingNotice';
import LocalImage from '../../components/LocalImage';
import { usePreviewAccess } from '../../components/PreviewAccessContext';
import { Button, Field, Input, Message, Select } from '../../components/ui';
import {
  nearestExam,
  validateExam,
  examGradeLabel,
  type ExamDate,
  type ExamDraft,
  type ExamGrade,
  gradeNameMismatch,
} from './examDatesPreview';
import '../../styles/exam-dates.css';
import { formatExamDate } from '../../utils/datetime.ts';
export default function A06ExamDatesPage({
  exams: previewExams,
  onChange: previewOnChange,
  today,
  onHome,
  onMyPage,
  onExit,
  live = false,
}: {
  live?: boolean;
  exams: ExamDate[];
  onChange: (exams: ExamDate[]) => void;
  today: string;
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
}) {
  const { onAdmin } = usePreviewAccess();
  const [liveExams, setLiveExams] = useState<ExamDate[]>([]);
  const exams = live ? liveExams : previewExams;
  const onChange = live ? setLiveExams : previewOnChange;
  const [loading, setLoading] = useState(live);
  const [loadError, setLoadError] = useState('');
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const operation = useRef(false);
  useEffect(() => {
    if (!live) return;
    let active = true;
    getExamDates()
      .then((value) => {
        if (active) {
          setLiveExams(value);
          setLoadError('');
        }
      })
      .catch((error: unknown) => {
        if (active)
          setLoadError(
            error instanceof Error
              ? error.message
              : '試験日を取得できませんでした。',
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [live, reload]);
  const locked = loading || busy || Boolean(loadError);
  async function perform(action: () => Promise<void>) {
    if (operation.current || locked) return;
    operation.current = true;
    setBusy(true);
    setErrors([]);
    setNotice('');
    try {
      await action();
    } catch (error) {
      setErrors([
        error instanceof Error ? error.message : '処理に失敗しました。',
      ]);
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState<ExamDraft>({
    name: '',
    date: '',
    grade: null,
  });
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const errorsRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const upcoming = nearestExam(exams, today);
  const sorted = [...exams].sort(
    (a, b) => a.date.localeCompare(b.date) || a.id - b.id,
  );
  useEffect(() => {
    if (errors.length) errorsRef.current?.focus();
  }, [errors]);
  function canDiscard() {
    return !dirty || window.confirm('入力中の試験日設定を破棄しますか？');
  }
  useHistoryLeave(leave);
  function leave(callback: () => void) {
    if (operation.current) return;
    if (canDiscard()) callback();
  }
  function reset() {
    setEditingId(null);
    setDraft({ name: '', date: '', grade: null });
    setDirty(false);
    setErrors([]);
  }
  function edit(exam: ExamDate) {
    if (!canDiscard()) return;
    setEditingId(exam.id);
    setDraft({ name: exam.name, date: exam.date, grade: exam.grade ?? null });
    setDirty(false);
    setErrors([]);
    setNotice('');
    titleRef.current?.focus();
  }
  function save() {
    const issues = validateExam(draft, exams, editingId ?? undefined);
    if (live && draft.name.trim().length > 100)
      issues.push('試験名は100文字以内で入力してください。');
    setErrors(issues);
    if (issues.length) return;
    // 試験名の級と対象の級が違うときは、集計される級を確かめてから保存する
    const mismatch = gradeNameMismatch(draft.name, draft.grade);
    if (
      mismatch &&
      !window.confirm(`${mismatch}
このまま保存しますか？`)
    )
      return;
    if (live) {
      void perform(async () => {
        const saved = await saveExamDate(
          draft,
          editingId,
          exams.find((exam) => exam.id === editingId)?.version,
        );
        setLiveExams((rows) =>
          rows.some((row) => row.id === saved.id)
            ? rows.map((row) => (row.id === saved.id ? saved : row))
            : [...rows, saved],
        );
        reset();
        setNotice('試験日を保存しました。学習ホームにも反映されます。');
      });
      return;
    }
    const value = {
      name: draft.name.trim(),
      date: draft.date,
      grade: draft.grade ?? null,
    };
    onChange(
      editingId === null
        ? [
            ...exams,
            { ...value, id: Math.max(0, ...exams.map((exam) => exam.id)) + 1 },
          ]
        : exams.map((exam) =>
            exam.id === editingId ? { ...exam, ...value } : exam,
          ),
    );
    setNotice(
      'プレビュー内に試験日を反映しました。ホームでも確認できます。DBには保存されていません。',
    );
    reset();
  }
  function remove(exam: ExamDate) {
    if (editingId === exam.id && !canDiscard()) return;
    if (
      !window.confirm(
        `「${exam.name}」（${formatExamDate(exam.date)}）を${live ? 'DB' : 'プレビュー'}から削除しますか？`,
      )
    )
      return;
    if (live) {
      void perform(async () => {
        await deleteExamDate(exam.id);
        setLiveExams((rows) => rows.filter((row) => row.id !== exam.id));
        if (editingId === exam.id) reset();
        setNotice('試験日を削除しました。学習ホームにも反映されます。');
      });
      return;
    }
    onChange(exams.filter((row) => row.id !== exam.id));
    if (editingId === exam.id) reset();
    setNotice(
      'プレビュー内の試験日を削除しました。実際の登録データは変更していません。',
    );
  }
  return (
    <div className="home-page">
      <a className="skip-link" href="#exam-dates-main">
        本文へ移動
      </a>
      <LearnerHeader
        activePage="admin"
        onHome={() => leave(onHome)}
        onMyPage={() => leave(onMyPage)}
        onExit={() => leave(onExit)}
        onAdminNavigate={() => leave(onAdmin)}
      />
      <main className="home-content" id="exam-dates-main">
        <div className="home-preview-note">
          {live ? (
            <>
              試験日の設定 <span>登録・編集・削除はDBに反映されます。</span>
            </>
          ) : (
            <>
              開発用プレビュー{' '}
              <span>試験日は操作確認用です。DBへの保存は未接続です。</span>
            </>
          )}
        </div>
        <div className="admin-title-row">
          <div>
            <p className="home-eyebrow">次の目標を、みんなで共有する。</p>
            <h1 data-page-title tabIndex={-1}>
              試験日の設定
            </h1>
            <p>試験名・対象の級・日程を登録・編集できます。</p>
          </div>
          <Button
            className="mypage-back"
            type="button"
            variant="secondary"
            onClick={() => leave(onAdmin)}
          >
            ← 管理者メニューへ
          </Button>
        </div>
        <FloatingNotice message={notice} onDismiss={() => setNotice('')} />
        {loading && <p role="status">試験日を読み込んでいます…</p>}
        {busy && <p role="status">保存処理中です…</p>}
        {loadError && (
          <div role="alert">
            {loadError}
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setLoading(true);
                setReload((value) => value + 1);
              }}
            >
              再読み込み
            </Button>
          </div>
        )}
        <fieldset className="edit-content-fieldset" disabled={locked}>
          <legend className="visually-hidden">試験日の管理</legend>
          <div className="exam-settings-layout">
            <section className="quiz-card">
              <h2 ref={titleRef} tabIndex={-1}>
                {editingId === null ? '試験日を追加' : '試験日を編集'}
              </h2>
              <form
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  save();
                }}
              >
                <Field>
                  試験名
                  <Input
                    type="text"
                    maxLength={live ? 100 : 120}
                    value={draft.name}
                    placeholder="例：2級 土木施工管理技士 第二次検定"
                    onChange={(event) => {
                      setDraft((prev) => ({
                        ...prev,
                        name: event.target.value,
                      }));
                      setDirty(true);
                      setErrors([]);
                    }}
                  />
                </Field>
                <Field as="div">
                  対象の級
                  <Select
                    label="対象の級"
                    aria-label="対象の級"
                    value={draft.grade ?? ''}
                    onValueChange={(value) => {
                      setDraft((prev) => ({
                        ...prev,
                        grade: (value || null) as ExamGrade,
                      }));
                      setDirty(true);
                      setErrors([]);
                    }}
                  >
                    <option value="">共通（1級・2級）</option>
                    <option value="1">1級</option>
                    <option value="2">2級</option>
                  </Select>
                  <small className="exam-grade-hint">
                    成績確認の集計は、試験名ではなくこの「対象の級」で決まります。
                    {gradeNameMismatch(draft.name, draft.grade) &&
                      ` ${gradeNameMismatch(draft.name, draft.grade)}`}
                  </small>
                </Field>
                <Field>
                  試験日
                  <Input
                    type="date"
                    min="2000-01-01"
                    max="9999-12-31"
                    value={draft.date}
                    onChange={(event) => {
                      setDraft((prev) => ({
                        ...prev,
                        date: event.target.value,
                      }));
                      setDirty(true);
                      setErrors([]);
                    }}
                  />
                </Field>
                <p className="chart-footnote">
                  過去の日程も管理できます。学習者のホームには、本人が選んだ試験日をすべて表示します。
                </p>
                {errors.length > 0 && (
                  <Message as="div" tone="error" ref={errorsRef} tabIndex={-1}>
                    <ul>
                      {errors.map((error) => (
                        <li key={error}>{error}</li>
                      ))}
                    </ul>
                  </Message>
                )}
                <div className="question-editor-actions">
                  <Button
                    className="dialog-primary"
                    type="submit"
                    variant="primary"
                  >
                    {editingId === null ? '追加' : '保存'}
                    {!live && '（プレビュー内）'}
                  </Button>
                  {(editingId !== null || dirty) && (
                    <Button
                      className="mypage-back"
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        if (canDiscard()) reset();
                      }}
                    >
                      入力を取り消す
                    </Button>
                  )}
                </div>
              </form>
              <div className="report-cheer">
                <LocalImage
                  filename="mascot.png"
                  alt="マスコット"
                  className="report-mascot"
                />
                <p>
                  試験日を設定してくれてありがとう！目標の日に向けて、一緒に学んでいこう。
                </p>
              </div>
            </section>
            <section className="quiz-card">
              <h2>
                試験日一覧 <small>{exams.length}件</small>
              </h2>
              <p className="chart-footnote">
                今日：{formatExamDate(today)}（日本時間）
              </p>
              {sorted.length === 0 ? (
                <p>試験日がありません。左の欄から追加してください。</p>
              ) : (
                <ul className="exam-list">
                  {sorted.map((exam) => (
                    <li key={exam.id}>
                      <div>
                        <strong>{exam.name}</strong>
                        <span className="exam-grade-badge">
                          {examGradeLabel(exam.grade)}
                        </span>
                        <time dateTime={exam.date}>
                          {formatExamDate(exam.date)}
                        </time>
                        <small>
                          {exam.date < today
                            ? '過去の日程'
                            : upcoming?.id === exam.id
                              ? '最も近い試験'
                              : '今後の日程'}
                        </small>
                      </div>
                      <div className="exam-row-actions">
                        <Button
                          className="mypage-back"
                          type="button"
                          variant="secondary"
                          aria-label={`${exam.name}の試験日を編集`}
                          onClick={() => edit(exam)}
                        >
                          編集
                        </Button>
                        <Button
                          className="exam-delete-button"
                          type="button"
                          variant="secondary"
                          aria-label={`${exam.name}の試験日を削除`}
                          onClick={() => remove(exam)}
                        >
                          削除
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <div className="exam-home-preview">
                <h3>次の試験（管理者向けの参考）</h3>
                {upcoming ? (
                  <>
                    <strong>{upcoming.name}</strong>
                    <span className="exam-grade-badge">
                      {examGradeLabel(upcoming.grade)}
                    </span>
                    <p>
                      {formatExamDate(upcoming.date)} ／{' '}
                      {upcoming.days === 0
                        ? '本日が試験日'
                        : `残り${upcoming.days}日`}
                    </p>
                  </>
                ) : (
                  <p>今日以降の試験日はありません。</p>
                )}
                <p>
                  学習者のホームには、本人が選んだ試験日だけが表示されます。
                </p>
              </div>
            </section>
          </div>
        </fieldset>
        <p className="chart-footnote">
          {!live && (
            <>
              設定はこのプレビュー内で共有します。再読み込みすると操作確認用の初期データに戻ります。
            </>
          )}
        </p>
      </main>
    </div>
  );
}
