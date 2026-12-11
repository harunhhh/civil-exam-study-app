import QuestionBrowseLauncher from '../../components/QuestionBrowseLauncher';
import ResumeSummary from '../../components/ResumeSummary';
import PublishedMockPicker from '../../components/PublishedMockPicker';
import YearMultiSelect from '../../components/YearMultiSelect';
import '../../styles/question-browser.css';
import { recheckFilters, type ApiFilters } from '../../api/quiz';
import type { nearestExam } from '../admin/examDatesPreview';
import { lazy, Suspense, useRef, useState } from 'react';
import LocalImage from '../../components/LocalImage';
import { type QuizStart } from './quizPreviewData';
import { readQuizOptions } from './quizOptions';
import QuizOptionFields from '../../components/QuizOptionFields';
import LearnerHeader from '../../components/LearnerHeader';
import HomeProgressSummary from '../../components/HomeProgressSummary';
import { usePreviewAccess } from '../../components/PreviewAccessContext';
import {
  Button,
  DialogHeader,
  Field,
  FilterSelect,
  Select,
} from '../../components/ui';
import {
  fieldChoiceGroups,
  parseFieldChoice,
} from '../../components/filterOptions';

const MockExamHomePanel = lazy(
  () => import('../../components/MockExamHomePanel'),
);

const HomeNoticeBox = lazy(() => import('../../components/HomeNoticeBox'));

const ExamSettingsEditor = lazy(
  () => import('../../components/ExamSettingsEditor'),
);

type Action = 'field' | 'year' | 'wrong' | 'random' | 'test' | 'resume';
const actions: {
  id: Action;
  label: string;
  description: React.ReactNode;
  icon: string;
}[] = [
  {
    id: 'field',
    label: '分野別に学ぶ',
    description: '学びたい分野を選んで出題',
    icon: '▦',
  },
  {
    id: 'wrong',
    label: '間違えた問題を復習',
    description: '苦手な問題をもう一度',
    icon: '↺',
  },
  {
    id: 'year',
    label: '年度別に学ぶ',
    description: '過去問を年度から選ぶ',
    icon: '▤',
  },
  {
    id: 'random',
    label: 'ランダムに学ぶ',
    description: 'いろいろな分野に挑戦',
    icon: '⇄',
  },
  {
    id: 'test',
    label: '模擬問題',
    description: (
      <>
        公開された模擬問題を
        <br />
        個人採点で学ぶ
      </>
    ),
    icon: '✓',
  },
  { id: 'resume', label: '前回の続き', description: '準備中', icon: '▷' },
];

export default function S02HomePage({
  onExit,
  nextExam,
  onMyPage,
  onStartQuiz,
  onResumeQuiz,
  getFilters,
  onBrowse,
  onNoticePractice,
}: {
  onExit: () => void;
  nextExam: ReturnType<typeof nearestExam>;
  onMyPage: () => void;
  onStartQuiz: (start: QuizStart) => void | Promise<void>;
  onResumeQuiz?: (grade: number) => Promise<void>;
  getFilters?: (
    grade: number,
    examType?: 'first' | 'second',
  ) => Promise<ApiFilters>;
  onBrowse?: (query: string) => void;
  onNoticePractice?: (id: number) => void;
}) {
  const { currentUser } = usePreviewAccess();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState<{ grade: number; action: Action }>({
    grade: 2,
    action: 'field',
  });
  const [apiFilters, setApiFilters] = useState<ApiFilters | null>(null);
  // 試験種別を変えて条件を読み直しても、選んでいた分野・年度を残す
  const [field, setField] = useState('');
  const [year, setYear] = useState('');
  const [selectedYears, setSelectedYears] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [starting, setStarting] = useState(false);
  const requestVersion = useRef(0);
  const [notice, setNotice] = useState('');
  const [mockReload, setMockReload] = useState(0);
  // 「前回の続き」を開くたびに、中断した学習の要約を読み直す
  const [resumeReload, setResumeReload] = useState(0);
  const selectedAction = actions.find(
    (action) => action.id === selected.action,
  )!;
  const unavailable = selected.action === 'resume' && !onResumeQuiz;
  const yearChoices = getFilters
    ? (apiFilters?.years ?? [])
    : [2025, 2024, 2023];

  async function reloadFiltersForExamType(examType: 'first' | 'second') {
    if (
      !getFilters ||
      selected.action === 'test' ||
      selected.action === 'resume'
    )
      return;
    const version = ++requestVersion.current;
    setApiFilters(null);
    setLoading(true);
    setNotice('');
    try {
      const filters = await getFilters(
        selected.grade,
        examType === 'first' ? 'first' : undefined,
      );
      if (version === requestVersion.current) setApiFilters(filters);
    } catch (error) {
      if (version === requestVersion.current)
        setNotice(
          error instanceof Error
            ? error.message
            : '出題条件を取得できませんでした。',
        );
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }

  async function openAction(grade: number, action: Action) {
    setSelected({ grade, action });
    setField('');
    setYear('');
    setSelectedYears([]);
    setNotice('');
    if (action === 'test') setMockReload((value) => value + 1);
    if (action === 'resume') setResumeReload((value) => value + 1);
    dialogRef.current?.showModal();
    if (getFilters && action !== 'test' && action !== 'resume') {
      const version = ++requestVersion.current;
      setApiFilters(null);
      setLoading(true);
      try {
        const filters = await getFilters(grade);
        if (version === requestVersion.current) setApiFilters(filters);
      } catch (error) {
        if (version === requestVersion.current)
          setNotice(
            error instanceof Error
              ? error.message
              : '出題条件を取得できませんでした。',
          );
      } finally {
        if (version === requestVersion.current) setLoading(false);
      }
    }
  }

  return (
    <div className="home-page">
      <a className="skip-link" href="#home-main">
        本文へ移動
      </a>
      <LearnerHeader
        activePage="home"
        onHome={() => window.scrollTo({ top: 0 })}
        onMyPage={onMyPage}
        onExit={onExit}
      />
      <main className="home-content" id="home-main">
        <div className="home-preview-note">
          {getFilters ? '学習ホーム' : '開発用プレビュー'}{' '}
          <span>
            {getFilters
              ? '回答すると学習履歴に保存されます'
              : '認証・学習データには接続していません'}
          </span>
        </div>
        <section className="home-intro" aria-labelledby="home-title">
          <div>
            <p className="home-eyebrow">毎日の学びが、現場の力になる。</p>
            <h1 id="home-title" data-page-title tabIndex={-1}>
              土木施工管理技士<span>検定学習</span>
            </h1>
            <p>学びたい級と方法を選んで、今日の一歩を始めましょう。</p>
          </div>
          <div
            className={`home-mascot-area${getFilters && currentUser && onNoticePractice ? ' home-mascot-with-notices' : ''}`}
          >
            {getFilters && currentUser && onNoticePractice ? (
              <Suspense
                fallback={<p role="status">お知らせを読み込んでいます…</p>}
              >
                <HomeNoticeBox
                  key={currentUser.id}
                  canCheck={currentUser.role === 'learner'}
                  onPractice={onNoticePractice}
                />
              </Suspense>
            ) : (
              <span>今日はどの学び方にする？</span>
            )}
            <LocalImage
              filename="mascot.png"
              alt="マスコット"
              className="home-mascot"
            />
          </div>
        </section>
        {getFilters && currentUser && (
          <Suspense
            fallback={<p role="status">受験・学習の設定を読み込んでいます…</p>}
          >
            <ExamSettingsEditor
              afterCountdown={
                <Suspense fallback={null}>
                  <MockExamHomePanel isAdmin={currentUser?.role === 'admin'} />
                </Suspense>
              }
            />
          </Suspense>
        )}

        <section className="home-learning" aria-labelledby="learning-title">
          <div className="home-section-heading">
            <h2 id="learning-title" tabIndex={-1}>
              学習を始める
            </h2>
            <span>級ごとに、好きな学び方を選べます</span>
          </div>
          <div className="home-grade-grid">
            {[2, 1].map((grade) => (
              <section
                className="home-grade-card"
                key={grade}
                aria-labelledby={`grade-${grade}`}
              >
                <div className="grade-heading">
                  <div>
                    <span className="grade-kicker">土木施工管理技士</span>
                    <h3 id={`grade-${grade}`}>
                      <strong>{grade}</strong>級
                    </h3>
                  </div>
                  <span className="grade-tag">
                    {grade === 2 ? '2級の学習メニュー' : '1級の学習メニュー'}
                  </span>
                </div>
                <div className="learning-actions">
                  {actions.map((action) => (
                    <button
                      className={`learning-action ${action.id === 'resume' && !onResumeQuiz ? 'upcoming-action' : ''}`}
                      type="button"
                      key={action.id}
                      onClick={() => openAction(grade, action.id)}
                    >
                      <span className="learning-icon" aria-hidden="true">
                        {action.icon}
                      </span>
                      <span>
                        <strong>{action.label}</strong>
                        <small>
                          {action.id === 'resume' && onResumeQuiz
                            ? '中断した学習を再開'
                            : action.description}
                        </small>
                      </span>
                      <span className="learning-arrow" aria-hidden="true">
                        →
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </section>
        {nextExam && !getFilters && (
          <section
            className="home-study-period"
            aria-label={getFilters ? '次の試験日' : '次の試験日（プレビュー）'}
          >
            <div>
              <span className="period-label">
                次の試験 {!getFilters && <small>プレビュー</small>}
              </span>
              <strong>{nextExam.name}</strong>
            </div>
            <p>
              試験日：<time dateTime={nextExam.date}>{nextExam.date}</time>
            </p>
            <div className="period-remaining">
              {nextExam.days === 0 ? (
                <strong>本日</strong>
              ) : (
                <>
                  <span>残り</span>
                  <strong>{nextExam.days}</strong>
                  <span>日</span>
                </>
              )}
            </div>
          </section>
        )}

        {getFilters && (
          <div className="home-overview-grid">
            <HomeProgressSummary />
            {onBrowse && (
              <QuestionBrowseLauncher
                getFilters={getFilters}
                onBrowse={onBrowse}
              />
            )}
          </div>
        )}
        <section className="home-team" aria-label="学習の応援">
          <div>
            <p className="home-eyebrow">みんなで、次の一歩へ。</p>
            <p className="home-bottom-note">
              少しずつ、着実に。自分のペースで学びを積み重ねましょう。
            </p>
          </div>
          <LocalImage
            filename="みんなで(背景透過).png"
            alt="キャラクターたち"
            className="home-team-image"
          />
        </section>
      </main>
      <footer className="home-footer">
        <span>〇〇建設株式会社</span>
        <span>施工管理技士 学習アプリ</span>
      </footer>
      <dialog
        className="learning-dialog"
        ref={dialogRef}
        aria-labelledby="learning-dialog-title"
        onCancel={(event) => {
          if (starting) event.preventDefault();
        }}
        onClose={() => {
          requestVersion.current++;
          setNotice('');
        }}
      >
        <DialogHeader
          titleId="learning-dialog-title"
          title={selectedAction.label}
          closeLabel="閉じる"
          onClose={() => {
            if (!starting) dialogRef.current?.close();
          }}
        />
        <p className="dialog-grade">{selected.grade}級 土木施工管理技士</p>
        {unavailable ? (
          <>
            <p>中断した学習の保存・再開は、今後の仕様決定後に追加します。</p>
            <Button
              variant="primary"
              className="dialog-submit"
              onClick={() => dialogRef.current?.close()}
              type="button"
            >
              ホームに戻る
            </Button>
          </>
        ) : selected.action === 'test' ? (
          <PublishedMockPicker
            key={`${selected.grade}:${mockReload}`}
            grade={selected.grade}
            live={Boolean(getFilters)}
          />
        ) : selected.action === 'resume' ? (
          <>
            {onResumeQuiz && (
              <ResumeSummary
                key={`${selected.grade}-${resumeReload}`}
                grade={selected.grade}
              />
            )}
            <p>この級で最後に中断した学習を、保存したところから再開します。</p>
            <Button
              variant="primary"
              className="dialog-submit"
              type="button"
              disabled={starting}
              onClick={async () => {
                if (starting || !onResumeQuiz) return;
                setStarting(true);
                setNotice('');
                try {
                  await onResumeQuiz(selected.grade);
                  dialogRef.current?.close();
                } catch (error) {
                  setNotice(
                    error instanceof Error
                      ? error.message
                      : '学習を再開できませんでした。',
                  );
                } finally {
                  setStarting(false);
                }
              }}
            >
              {starting ? '読み込み中…' : '前回の続きから再開する →'}
            </Button>
            <div className="dialog-notice" role="status">
              {notice}
            </div>
          </>
        ) : (
          <form
            key={`${selected.grade}-${selected.action}`}
            onSubmit={async (event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              if (selected.action === 'resume') return;
              if (starting || loading) return;
              const choice = parseFieldChoice(field);
              const subfieldId =
                getFilters && choice.subfield
                  ? Number(choice.subfield)
                  : undefined;
              const fieldName = getFilters
                ? choice.field
                : (
                    {
                      earthwork: '土工',
                      concrete: 'コンクリート',
                      management: '施工管理',
                      law: '法規',
                    } as Record<string, string>
                  )[field];
              const hasYearSelection =
                selectedYears.length > 0 ||
                yearChoices.some((value) => String(value) === year);
              if (
                (selected.action === 'field' && !fieldName) ||
                (selected.action === 'year' && !hasYearSelection)
              ) {
                setNotice('出題条件を選んでください。');
                return;
              }
              setStarting(true);
              setNotice('');
              const yearsPayload =
                selectedYears.length > 0
                  ? selectedYears
                  : year
                    ? [Number(year)]
                    : undefined;
              const start: QuizStart = {
                grade: selected.grade,
                mode: selected.action,
                field: fieldName,
                ...(subfieldId ? { subfieldId } : {}),
                year:
                  selected.action === 'year'
                    ? selectedYears.length === 1
                      ? selectedYears[0]
                      : year
                        ? Number(year)
                        : (selectedYears[0] ?? undefined)
                    : undefined,
                years:
                  selected.action === 'year' || selected.action === 'random'
                    ? yearsPayload
                    : undefined,
                ...readQuizOptions(data),
              };
              try {
                await onStartQuiz(start);
                dialogRef.current?.close();
              } catch (error) {
                const message =
                  error instanceof Error
                    ? error.message
                    : '出題できませんでした。';
                if (getFilters) {
                  const checked = await recheckFilters(
                    getFilters,
                    start,
                    message,
                  );
                  if (checked.filters) setApiFilters(checked.filters);
                  setNotice(checked.message);
                } else setNotice(message);
              } finally {
                setStarting(false);
              }
            }}
          >
            <p className="dialog-description">
              {getFilters
                ? '選んだ条件に合う問題を出題します。'
                : '選んだ条件で操作確認用のサンプル問題を表示します。実際の過去問・履歴には接続していません。'}
              {loading && ' 出題条件を読み込み中…'}
            </p>
            {selected.action === 'field' && getFilters && (
              <FilterSelect
                label="学ぶ分野"
                ariaLabel="学ぶ分野を選ぶ"
                value={field}
                onChange={setField}
                disabled={loading || starting}
                options={[{ value: '', label: '分野を選んでください' }]}
                groups={fieldChoiceGroups(
                  apiFilters?.fields ?? [],
                  (apiFilters?.subfields ?? []).map((subfield) => ({
                    field: subfield.field,
                    key: String(subfield.subfield_id),
                    name: subfield.name,
                  })),
                )}
                searchLabel="分野・小分類の名前で検索"
                emptyLabel="条件に合う分野はありません。"
              />
            )}
            {selected.action === 'field' && !getFilters && (
              <Field as="div">
                学ぶ分野{!getFilters && '（サンプル）'}
                <Select
                  label="学ぶ分野"
                  value={field}
                  onValueChange={setField}
                  disabled={loading || starting}
                >
                  <option value="">分野を選んでください</option>
                  {(getFilters
                    ? (apiFilters?.fields ?? [])
                    : ['土工', 'コンクリート', '施工管理', '法規']
                  ).map((value) => (
                    <option
                      key={value}
                      value={
                        getFilters
                          ? value
                          : (
                              {
                                土工: 'earthwork',
                                コンクリート: 'concrete',
                                施工管理: 'management',
                                法規: 'law',
                              } as Record<string, string>
                            )[value]
                      }
                    >
                      {value}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {selected.action === 'year' && (
              <YearMultiSelect
                label={`学ぶ年度${getFilters ? '' : '（サンプル）'}`}
                emptySelectionLabel="年度を選んでください"
                years={yearChoices}
                selectedYears={selectedYears}
                onChange={(next) => {
                  setSelectedYears(next);
                  setYear(next.length === 1 ? String(next[0]) : '');
                }}
                disabled={loading || starting}
              />
            )}
            {selected.action === 'random' && (
              <YearMultiSelect
                label="出題対象の年度（任意・未選択時は全年度）"
                emptySelectionLabel="すべての年度（全年度から出題）"
                years={yearChoices}
                selectedYears={selectedYears}
                onChange={setSelectedYears}
                disabled={loading || starting}
              />
            )}
            {selected.action === 'field' && (
              <p>選んだ分野から、年度を問わず出題します。</p>
            )}
            {selected.action === 'year' && (
              <p>選んだ年度から、すべての分野を対象に出題します。</p>
            )}
            {selected.action === 'wrong' && (
              <>
                <div className="wrong-question-count">
                  <span>これまでに間違えた問題数（{selected.grade}級）</span>
                  <strong>未取得</strong>
                  <small>学習履歴との接続後に表示されます。</small>
                </div>
                <p>すべての分野・年度の履歴から、間違えた問題を復習します。</p>
              </>
            )}
            {selected.action === 'random' && (
              <p>この級のすべての分野・年度から、ランダムに出題します。</p>
            )}
            <QuizOptionFields
              mode={selected.action}
              live={Boolean(getFilters)}
              disabled={loading || starting}
              grade={selected.grade}
              onExamTypeChange={(next) => void reloadFiltersForExamType(next)}
              year={
                selected.action === 'year' && !loading
                  ? selectedYears
                      .filter((value) => yearChoices.includes(value))
                      .join(',') ||
                    (yearChoices.some((value) => String(value) === year)
                      ? year
                      : '')
                  : ''
              }
            />
            <Button
              variant="primary"
              className="dialog-submit"
              type="submit"
              disabled={
                starting || loading || Boolean(getFilters && !apiFilters)
              }
            >
              {starting ? '読み込み中…' : 'この条件で学習する →'}
            </Button>
            <div className="dialog-notice" role="status">
              {notice}
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
