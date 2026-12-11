import { useHistoryLeave } from '../../navigation/usePageRoute';
import { singleAnswerQuestions } from './singleAnswerQuestions';
import {
  recheckFilters,
  type ApiFilters,
  type SelfAssessment,
} from '../../api/quiz';
import { ApiError } from '../../api/client';
import type {
  LearningSessionClient,
  LearningSnapshot,
} from '../../api/learningSessions';
import type { QuizQuestion } from './quizPreviewData';
import { usePreviewAccess } from '../../components/PreviewAccessContext';

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react';
import {
  createDemoSession,
  gradeDemo,
  type AnswerResult,
  type QuizStart,
} from './quizPreviewData';

const EXPERINCE_QUESTION_ID = -999;
const EXPERINCE_BLANK_ID = -9999;

const DEFAULT_EXPERIENCE_TEXT = `〔設問１〕
⑴ 工事名：
⑵ 工事の内容：
  ① 発注者名：
  ② 工事場所：
  ③ 工期：
  ④ 主な工種：
  ⑤ 施工量：
⑶ 工事現場における施工管理上のあなたの立場：

〔設問2〕
技術的な課題：

検討した内容：

現場で実施した対応処置：`;

function createExperienceQuestion(grade: number, year: number): QuizQuestion {
  return {
    question_id: EXPERINCE_QUESTION_ID,
    grade,
    year,
    field: '施工経験記述',
    number: 1,
    text: '【問題 1】 あなたが経験した土木工事のうちから1つの工事を選び，次の〔設問１〕，〔設問２〕に答えなさい。\n\n〔注意〕 あなたが経験した工事でないことが判明した場合は失格となります。\n\n〔設問１〕 あなたが経験した土木工事について，次の事項を解答欄に明確に記入しなさい。\n〔注意〕 経験した土木工事は，あなたが工事請負者の技術者の場合は，あなたの所属会社が受注した工事について記述してください。従って，あなたの所属会社が二次下請業者の場合は，発注者名は一次下請業者名となります。なお，あなたの所属が発注機関の場合の発注者名は，所属機関名となります。\n⑴ 工事名\n⑵ 工事の内容\n  ① 発注者名\n  ② 工事場所\n  ③ 工期\n  ④ 主な工種\n  ⑤ 施工量\n⑶ 工事現場における施工管理上のあなたの立場\n\n〔設問2〕 上記の工事を実施するために設けた仮設工で，特に留意した技術的な課題，その課題を解決するために検討した内容及び現場で実施した対応処置を，解答欄に具体的に記述しなさい。',
    diagram: false,
    question_type: 'short_answer',
    blanks: [
      {
        blank_id: EXPERINCE_BLANK_ID,
        label: '記述解答',
        choices: null,
      },
    ],
  };
}

function ensureMockQuestions(
  questions: QuizQuestion[],
  start: QuizStart,
): QuizQuestion[] {
  if (start.mode !== 'test' || questions.length === 0) return questions;
  if (
    questions.some(
      (q) => q.question_id === EXPERINCE_QUESTION_ID || q.number === 1,
    )
  ) {
    return questions;
  }
  const year = questions[0].year;
  const expQ = createExperienceQuestion(start.grade, year);
  return [expQ, ...questions];
}

const modes = [
  { id: 'field', label: '分野別に学ぶ' },
  { id: 'year', label: '年度別に学ぶ' },
  { id: 'wrong', label: '間違えた問題を復習' },
  { id: 'random', label: 'ランダムに学ぶ' },
] as const;

function formatSeconds(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}
export function useQuizPage({
  start,
  onHome,
  onMyPage,
  onExit,
  live,
}: {
  start: QuizStart;
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
  live?: {
    initialQuestions: QuizQuestion[];
    filters: ApiFilters;
    getFilters?: (
      grade: number,
      examType?: 'first' | 'second',
    ) => Promise<ApiFilters>;
    createSession: (start: QuizStart) => Promise<QuizQuestion[]>;
    grade: (
      question: QuizQuestion,
      answers: Record<number, string>,
      self?: SelfAssessment,
    ) => Promise<AnswerResult[]>;
    persistence?: LearningSessionClient;
  };
}) {
  const { onAdmin } = usePreviewAccess();
  const [session, setSession] = useState(() =>
    ensureMockQuestions(
      live?.initialQuestions ??
        singleAnswerQuestions(createDemoSession(start), start),
      start,
    ),
  );
  const [settings, setSettings] = useState(start);
  const [pending, setPending] = useState(start);
  const persistence = settings.mode === 'test' ? undefined : live?.persistence;
  const reviewSession = useRef(persistence?.snapshot.session_id);
  const reviewVersion = useRef(0);
  const beginning = useRef(false);
  const [index, setIndex] = useState(persistence?.snapshot.index ?? 0);
  const [answers, setAnswers] = useState<Record<number, string>>(() => {
    if (persistence?.snapshot.answers) {
      return persistence.snapshot.answers;
    }
    const initial: Record<number, string> = {};
    if (start.mode === 'test') {
      initial[EXPERINCE_BLANK_ID] = DEFAULT_EXPERIENCE_TEXT;
    }
    return initial;
  });
  // 模擬テスト用：問題ごとの全回答を保持
  const [allAnswers, setAllAnswers] = useState<
    Record<number, Record<number, string>>
  >(() => {
    const initial: Record<number, Record<number, string>> = {};
    if (start.mode === 'test') {
      initial[0] = { [EXPERINCE_BLANK_ID]: DEFAULT_EXPERIENCE_TEXT };
    }
    return initial;
  });
  // 模擬テスト用：採点完了後の全問題結果
  const [examResults, setExamResults] = useState<Record<
    number,
    AnswerResult[]
  > | null>(null);
  // 学習完了後に問題を選択して結果・解説を確認するためのインデックス
  const [completedReviewIndex, setCompletedReviewIndex] = useState<
    number | null
  >(null);
  // 完了した学習の全問題の回答・結果のキャッシュ（通常学習用）
  const [historyResults, setHistoryResults] = useState<
    Record<number, AnswerResult[]>
  >(() =>
    Object.fromEntries(
      Object.entries(persistence?.snapshot.review ?? {}).map(([key, value]) => [
        key,
        value.results,
      ]),
    ),
  );
  const [historyAnswers, setHistoryAnswers] = useState<
    Record<number, Record<number, string>>
  >(() =>
    Object.fromEntries(
      Object.entries(persistence?.snapshot.review ?? {}).map(([key, value]) => [
        key,
        value.answers,
      ]),
    ),
  );
  const [results, setResults] = useState<AnswerResult[] | null>(
    persistence?.snapshot.results ?? null,
  );
  // 模擬テスト採点完了後に問題を選択して詳細表示しているかどうか
  const [selectedReviewIndex, setSelectedReviewIndex] = useState<number | null>(
    null,
  );
  // 自己採点で、答えを見たあと正誤を選ぶ前の結果（履歴にはまだ残していない）
  const [reference, setReference] = useState<AnswerResult[] | null>(
    persistence?.snapshot.reference ?? null,
  );
  const [reporting, setReporting] = useState(false);
  const [completed, setCompleted] = useState(
    persistence?.snapshot.completed ?? false,
  );
  const [score, setScore] = useState(
    persistence?.snapshot.score ?? { correct: 0, answered: 0 },
  );
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  // 出題したあとに問題が変更・削除されて採点できなかったとき、この問題をとばせるようにする
  const [skippable, setSkippable] = useState(
    persistence?.snapshot.unavailable.includes(persistence.snapshot.index) ??
      false,
  );
  const [saveStatus, setSaveStatus] = useState('');
  const applySnapshot = useCallback((snapshot: LearningSnapshot) => {
    if (reviewSession.current && reviewSession.current !== snapshot.session_id)
      return;
    if (snapshot.version < reviewVersion.current) return;
    reviewSession.current = snapshot.session_id;
    reviewVersion.current = snapshot.version;
    setSession(snapshot.questions);
    setSettings({ ...snapshot.start, count: snapshot.start.count ?? Infinity });
    setIndex(snapshot.index);
    setAnswers(snapshot.answers);
    setResults(snapshot.results);
    setReference(snapshot.reference);
    setCompleted(snapshot.completed);
    setScore(snapshot.score);
    if (snapshot.review) {
      setHistoryResults(
        Object.fromEntries(
          Object.entries(snapshot.review).map(([key, value]) => [
            key,
            value.results,
          ]),
        ),
      );
      setHistoryAnswers(
        Object.fromEntries(
          Object.entries(snapshot.review).map(([key, value]) => [
            key,
            value.answers,
          ]),
        ),
      );
    }
    if (snapshot.results) {
      setHistoryAnswers((prev) => ({
        ...prev,
        [snapshot.index]: snapshot.answers,
      }));
      setHistoryResults((prev) => ({
        ...prev,
        [snapshot.index]: snapshot.results!,
      }));
    }
    setSkippable(snapshot.unavailable.includes(snapshot.index));
    setNotice('');
    setSaveStatus('学習を保存しました');
  }, []);
  // アンマウントや次の入力後に、古い保存応答で表示を上書きしない。
  useEffect(() => {
    if (!persistence || completed || results || reference || skippable || busy)
      return;
    let active = true;
    const timer = window.setTimeout(() => {
      // 送信中に元の値へ戻した入力も、先行する保存の後で必ず保存する。
      // 比較は入力時でなく送信直前に行い、待機中の操作も考慮する。
      if (
        !persistence.hasPendingUpdates &&
        JSON.stringify(answers) === JSON.stringify(persistence.snapshot.answers)
      )
        return;
      setSaveStatus('入力を保存中…');
      persistence.command('draft', index, answers).then(
        (snapshot) => {
          if (active) {
            if (
              snapshot.results ||
              snapshot.reference ||
              snapshot.completed ||
              snapshot.index !== index
            )
              applySnapshot(snapshot);
            else setSaveStatus('入力を保存しました');
          }
        },
        (error: unknown) => {
          if (active)
            setSaveStatus(
              error instanceof Error
                ? `入力を保存できませんでした：${error.message}`
                : '入力を保存できませんでした。',
            );
        },
      );
    }, 500);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    answers,
    index,
    completed,
    results,
    reference,
    skippable,
    busy,
    persistence,
    applySnapshot,
  ]);
  useEffect(() => {
    if (!persistence) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (
        busy ||
        persistence.hasPendingUpdates ||
        (!results &&
          !reference &&
          !completed &&
          JSON.stringify(answers) !==
            JSON.stringify(persistence.snapshot.answers))
      ) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [answers, results, reference, completed, busy, persistence]);
  const [filters, setFilters] = useState(live?.filters);
  // 試験種別を変えて条件を読み直しても、選んでいた分野・年度を残す
  const [picked, setPicked] = useState<{
    field: string;
    year: string;
    years?: number[];
  }>({ field: '', year: '' });
  const dialogRef = useRef<HTMLDialogElement>(null);
  const resultRef = useRef<HTMLElement>(null);
  const questionRef = useRef<HTMLHeadingElement>(null);

  const isMockExam = settings.mode === 'test';
  // 1級: 3時間 (10800秒), 2級: 2時間30分 (9000秒)
  const initialTime = settings.grade === 1 ? 180 * 60 : 150 * 60;
  const [timeLeft, setTimeLeft] = useState<number>(initialTime);
  const [timeUp, setTimeUp] = useState(false);
  const [initialDeadline] = useState(() => Date.now() + initialTime * 1000);
  const examDeadline = useRef(initialDeadline);
  const examSubmissions = useRef(
    new Map<number, { answers: string; results: AnswerResult[] }>(),
  );
  const finishingExam = useRef(false);

  const question = session[index];
  const selfAssessed =
    !question?.peer_review_required &&
    Boolean(live) &&
    question?.blanks.some((blank) => !blank.choices?.length) &&
    ['short_answer', 'correction'].includes(question?.question_type ?? '');
  const shown = isMockExam
    ? examResults
      ? (examResults[index] ?? null)
      : null
    : (results ?? reference);
  const pendingAnswerCount = Object.values({
    ...historyResults,
    ...(results ? { [index]: results } : {}),
  })
    .flat()
    .filter((result) => result.is_correct == null).length;
  const gradedAnswerCount = Math.max(0, score.answered - pendingAnswerCount);
  const accuracy =
    gradedAnswerCount === 0 ? 0 : (score.correct / gradedAnswerCount) * 100;
  const completionMessage =
    pendingAnswerCount > 0
      ? '提出を受け付けました。採点結果はお知らせで確認できます。'
      : accuracy === 100
        ? '全問正解、すごいね！しっかり身についているよ。お疲れさま！'
        : accuracy >= 80
          ? 'よくできたね！あと少しで全問正解。間違えたところを見直して、さらに自信をつけよう！'
          : accuracy >= 60
            ? '最後まで頑張ったね！正解できたところは大切な積み重ね。苦手なところも一緒に復習しよう！'
            : '最後まで取り組んでえらいね！間違いは学びのチャンス。ひと息ついて、一つずつ覚えていこう！';

  // 模擬テストの一括採点
  const finishExam = useCallback(
    async (isAuto = false) => {
      if (busy || completed || finishingExam.current) return;
      finishingExam.current = true;
      setBusy(true);
      setNotice(
        isAuto ? '制限時間になりました。解答を採点しています…' : '採点中…',
      );
      try {
        const allResultsMap: Record<number, AnswerResult[]> = {};
        let totalCorrect = 0;
        let totalAnswered = 0;

        // 現在の問題の回答を反映
        const finalAllAnswers = {
          ...allAnswers,
          [index]: answers,
        };

        for (let i = 0; i < session.length; i++) {
          const q = session[i];
          const qAnswers = finalAllAnswers[i] ?? {};
          if (q.question_id === EXPERINCE_QUESTION_ID) {
            // 経験記述は自動採点を行わず、採点対象外（正答数母数にも含めない）
            allResultsMap[i] = [
              {
                blank_id: EXPERINCE_BLANK_ID,
                is_correct: true,
                correct_answer: '経験記述のため省略',
                explanation:
                  '経験記述問題のため、自動採点・正答表示は省略されます。',
              },
            ];
            continue;
          }
          const previous = examSubmissions.current.get(i);
          const submittedAnswers = JSON.stringify(qAnswers);
          const graded =
            previous?.answers === submittedAnswers
              ? previous.results
              : live
                ? await live.grade(q, qAnswers)
                : gradeDemo(q, qAnswers);
          examSubmissions.current.set(i, {
            answers: submittedAnswers,
            results: graded,
          });
          allResultsMap[i] = graded;
          totalCorrect += graded.filter((r) => r.is_correct).length;
          totalAnswered += graded.length;
        }

        setExamResults(allResultsMap);
        setSelectedReviewIndex(null);
        setScore({ correct: totalCorrect, answered: totalAnswered });
        setCompleted(true);
        if (isAuto) {
          setTimeUp(true);
          setNotice('制限時間になりました。模擬テストを終了し採点しました。');
        } else {
          setNotice('');
        }
      } catch (error) {
        setNotice(
          error instanceof Error
            ? error.message
            : '採点中にエラーが発生しました。',
        );
      } finally {
        finishingExam.current = false;
        setBusy(false);
      }
    },
    [allAnswers, answers, busy, completed, index, live, session],
  );

  const tickExamTimer = useEffectEvent(() => {
    const remaining = Math.max(
      0,
      Math.ceil((examDeadline.current - Date.now()) / 1000),
    );
    setTimeLeft(remaining);
    if (remaining === 0) void finishExam(true);
    return remaining === 0;
  });
  // 入力や採点コールバックの変更で、終了時刻を延ばさない。
  useEffect(() => {
    if (!isMockExam || completed) return;
    const timer = setInterval(() => {
      if (tickExamTimer()) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [isMockExam, completed]);

  useEffect(() => {
    if ((results || reference) && !reporting && !completed) {
      resultRef.current?.focus({ preventScroll: true });
    }
  }, [results, reference, reporting, completed]);

  useEffect(() => {
    if (!results && !completed && !reporting) {
      questionRef.current?.focus({ preventScroll: true });
    }
  }, [index, session, completed, results, reporting]);

  useHistoryLeave(leaveQuiz);
  async function leaveQuiz(destination: () => void) {
    if (busy) return;
    if (
      !completed &&
      session.length > 0 &&
      !window.confirm(
        isMockExam
          ? '模擬テストを中断して移動しますか？現在の解答とタイマーはリセットされます。'
          : persistence
            ? '学習を保存して移動しますか？ホームの「前回の続き」から再開できます。'
            : live
              ? '学習を中断して移動しますか？未送信の解答は破棄されます。送信済みの履歴は保存されています。'
              : '学習を中断して移動しますか？入力中の解答と今回の結果は保存されません。',
      )
    )
      return;
    if (persistence && !completed && !results && !reference && !skippable) {
      setBusy(true);
      try {
        await persistence.command('draft', index, answers);
      } catch (error) {
        setNotice(
          error instanceof Error
            ? error.message
            : '学習を保存できませんでした。',
        );
        if (
          !(error instanceof ApiError) ||
          ![404, 409].includes(error.status) ||
          !window.confirm(
            '別の学習が保存されています。現在の入力を破棄し、保存済みの学習を開き直しますか？',
          )
        )
          return;
      } finally {
        setBusy(false);
      }
    }
    destination();
  }

  function switchMode(mode: QuizStart['mode']) {
    if (busy) return;
    setPending({
      grade: settings.grade,
      mode,
      field: '土工',
      year: 2025,
      count: 10,
    });
    dialogRef.current?.showModal();
  }

  async function begin(next: QuizStart) {
    if (busy || beginning.current) return;
    if (
      live &&
      ((next.mode === 'field' && !next.field) ||
        (next.mode === 'year' && !next.year))
    ) {
      setNotice('条件を選んでください。');
      return;
    }
    setBusy(true);
    beginning.current = true;
    setNotice('');
    try {
      if (live?.persistence && next.mode !== 'test') {
        const snapshot = await live.persistence.restart(next);
        reviewSession.current = snapshot.session_id;
        reviewVersion.current = 0;
        setHistoryResults({});
        setHistoryAnswers({});
        setCompletedReviewIndex(null);
        applySnapshot(snapshot);
        dialogRef.current?.close();
        questionRef.current?.focus();
        return;
      }
      const rawRows = live
        ? await live.createSession(next)
        : singleAnswerQuestions(createDemoSession(next), next);
      const rows = ensureMockQuestions(rawRows, next);
      setSession(rows);
      setHistoryResults({});
      setHistoryAnswers({});
      setCompletedReviewIndex(null);
      setSettings(next);
      setIndex(0);
      const initialMockAnswers: Record<number, string> = {};
      const initialAllAnswers: Record<number, Record<number, string>> = {};
      if (next.mode === 'test') {
        initialMockAnswers[EXPERINCE_BLANK_ID] = DEFAULT_EXPERIENCE_TEXT;
        initialAllAnswers[0] = {
          [EXPERINCE_BLANK_ID]: DEFAULT_EXPERIENCE_TEXT,
        };
      }
      setAnswers(initialMockAnswers);
      setAllAnswers(initialAllAnswers);
      setExamResults(null);
      setSelectedReviewIndex(null);
      setResults(null);
      setReference(null);
      setCompleted(false);
      setTimeUp(false);
      setTimeLeft(next.grade === 1 ? 180 * 60 : 150 * 60);
      examDeadline.current =
        Date.now() + (next.grade === 1 ? 180 : 150) * 60 * 1000;
      examSubmissions.current.clear();
      setScore({ correct: 0, answered: 0 });
      setSkippable(false);
      dialogRef.current?.close();
      questionRef.current?.focus();
    } catch (error) {
      const message =
        error instanceof Error ? error.message : '出題できませんでした。';
      if (live?.getFilters) {
        const checked = await recheckFilters(live.getFilters, next, message);
        if (checked.filters) setFilters(checked.filters);
        setNotice(checked.message);
      } else setNotice(message);
    } finally {
      beginning.current = false;
      setBusy(false);
    }
  }
  async function nextQuestion() {
    if (persistence) {
      if (busy) return;
      setBusy(true);
      try {
        applySnapshot(
          await persistence.command(skippable ? 'skip' : 'next', index),
        );
      } catch (error) {
        setNotice(
          error instanceof Error
            ? error.message
            : '進捗を保存できませんでした。',
        );
      } finally {
        setBusy(false);
      }
      return;
    }
    if (index + 1 === session.length) setCompleted(true);
    else {
      setIndex(index + 1);
      setAnswers({});
      setResults(null);
      setReference(null);
      setNotice('');
      setSkippable(false);
    }
    questionRef.current?.focus({ preventScroll: true });
  }

  // 模擬テスト用：問題移動
  function moveToQuestion(targetIndex: number) {
    if (targetIndex < 0 || targetIndex >= session.length) return;
    if (isMockExam && completed && examResults) {
      setSelectedReviewIndex(targetIndex);
    }
    if (targetIndex === index) return;
    // 現在の回答を保存
    setAllAnswers((prev) => ({
      ...prev,
      [index]: answers,
    }));
    // 次の問題の回答を復元
    setAnswers(allAnswers[targetIndex] ?? {});
    setIndex(targetIndex);
    if (!examResults) {
      questionRef.current?.focus({ preventScroll: true });
    }
  }

  function handleMockNext() {
    if (index + 1 < session.length) {
      moveToQuestion(index + 1);
    }
  }

  function handleMockPrev() {
    if (index > 0) {
      moveToQuestion(index - 1);
    }
  }

  function handleMockFinishConfirm() {
    const finalAllAnswers = { ...allAnswers, [index]: answers };
    // 未回答チェック
    let unansweredCount = 0;
    for (let i = 0; i < session.length; i++) {
      const q = session[i];
      const qAns = finalAllAnswers[i] ?? {};
      const isAnswered = q.blanks.every((b) =>
        Boolean(qAns[b.blank_id]?.trim()),
      );
      if (!isAnswered) unansweredCount++;
    }

    const confirmMsg =
      unansweredCount > 0
        ? `未回答または回答途中の問題が ${unansweredCount} 問あります。\n模擬テストを終了して採点しますか？`
        : 'すべての問題に回答済みです。\n模擬テストを終了して採点しますか？';

    if (window.confirm(confirmMsg)) {
      void finishExam(false);
    }
  }

  // self を省略すると自動採点。revealOnly は答えを見るだけ、selfJudged は自己採点の保存
  async function submit(self?: SelfAssessment) {
    if (!question || busy) return;
    setBusy(true);
    setNotice('');
    try {
      if (persistence) {
        applySnapshot(
          await persistence.command(
            self?.revealOnly
              ? 'reveal'
              : self?.selfJudged !== undefined
                ? 'judge'
                : 'answer',
            index,
            answers,
            self?.selfJudged,
          ),
        );
        return;
      }
      const graded = live
        ? await live.grade(question, answers, self)
        : gradeDemo(question, answers);
      if (self?.revealOnly) {
        setReference(graded);
        return;
      }
      setHistoryAnswers((prev) => ({ ...prev, [index]: { ...answers } }));
      setScore((prev) => ({
        correct: prev.correct + graded.filter((r) => r.is_correct).length,
        answered: prev.answered + graded.length,
      }));
      // 自己採点は答えをもう見ているので、正誤を選んだらすぐ次の問題へ進む
      if (self?.selfJudged !== undefined) {
        setHistoryResults((prev) => ({
          ...prev,
          [index]: graded,
        }));
        nextQuestion();
        return;
      }
      setHistoryResults((prev) => ({
        ...prev,
        [index]: graded,
      }));
      setResults(graded);
    } catch (error) {
      if (
        live &&
        error instanceof ApiError &&
        (error.status === 404 || error.status === 400)
      ) {
        setSkippable(true);
        setNotice(
          'この問題は出題したあとに変更または削除されたため、採点できませんでした。「この問題をとばす」で次へ進めます。',
        );
      } else
        setNotice(
          error instanceof Error
            ? error.message
            : '回答を送信できませんでした。',
        );
    } finally {
      setBusy(false);
    }
  }
  return {
    EXPERINCE_QUESTION_ID,
    accuracy,
    allAnswers,
    answers,
    begin,
    busy,
    completed,
    completedReviewIndex,
    completionMessage,
    dialogRef,
    examResults,
    filters,
    formatSeconds,
    gradedAnswerCount,
    handleMockFinishConfirm,
    handleMockNext,
    handleMockPrev,
    historyAnswers,
    historyResults,
    index,
    initialTime,
    isMockExam,
    leaveQuiz,
    live,
    modes,
    moveToQuestion,
    nextQuestion,
    notice,
    onAdmin,
    onExit,
    onHome,
    onMyPage,
    pending,
    persistence,
    picked,
    question,
    questionRef,
    reference,
    reporting,
    resultRef,
    results,
    saveStatus,
    score,
    selectedReviewIndex,
    selfAssessed,
    session,
    setAnswers,
    setCompletedReviewIndex,
    setFilters,
    setNotice,
    setPicked,
    setReporting,
    setSelectedReviewIndex,
    settings,
    shown,
    skippable,
    submit,
    switchMode,
    timeLeft,
    timeUp,
  };
}
