import { useEffect, useRef, useState } from 'react';
import type { ExperienceAnswer } from '../api/experience';
import {
  getExperienceQuestion,
  getExperienceQuestions,
  saveQuestionExperience,
  type ExperienceQuestion,
} from '../api/experienceQuestions';
import { useHistoryLeave } from '../navigation/usePageRoute';
import ExperienceAnswerForm from './ExperienceAnswerForm';
import { QuestionPrompt, QuestionFigures } from './question';
import { AutoTextarea, Button } from './ui';

export default function ExperienceWritingForm({
  onSaved,
  onCancel,
}: {
  onSaved: (answer: ExperienceAnswer) => void;
  onCancel: () => void;
}) {
  const [mode, setMode] = useState<'question' | 'template'>('question');
  const [dirty, setDirty] = useState(false);
  const busyRef = useRef(false);
  const confirmLeave = () =>
    !busyRef.current &&
    (!dirty ||
      window.confirm('保存していない答えがあります。移動してよいですか？'));
  useEffect(() => {
    if (!dirty) return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', prevent);
    return () => window.removeEventListener('beforeunload', prevent);
  }, [dirty]);
  useHistoryLeave((proceed) => {
    if (confirmLeave()) proceed();
  });
  return (
    <div onChangeCapture={() => setDirty(true)}>
      <div
        className="experience-form-actions"
        role="group"
        aria-label="経験記述の出題元"
      >
        <Button
          aria-pressed={mode === 'question'}
          onClick={() => {
            if (mode !== 'question' && confirmLeave()) {
              setMode('question');
              setDirty(false);
            }
          }}
        >
          登録された2級の問題
        </Button>
        <Button
          aria-pressed={mode === 'template'}
          onClick={() => {
            if (mode !== 'template' && confirmLeave()) {
              setMode('template');
              setDirty(false);
            }
          }}
        >
          ひな形から書く
        </Button>
      </div>
      {mode === 'template' ? (
        <ExperienceAnswerForm
          onSaved={onSaved}
          onBusyChange={(value) => {
            busyRef.current = value;
          }}
          onCancel={() => {
            if (confirmLeave()) onCancel();
          }}
        />
      ) : (
        <QuestionWritingForm
          busyRef={busyRef}
          onSaved={onSaved}
          onCancel={() => {
            if (confirmLeave()) onCancel();
          }}
          onDirty={setDirty}
        />
      )}
    </div>
  );
}

function QuestionWritingForm({
  onSaved,
  onCancel,
  onDirty,
  busyRef,
}: {
  onSaved: (answer: ExperienceAnswer) => void;
  onCancel: () => void;
  onDirty: (dirty: boolean) => void;
  busyRef: { current: boolean };
}) {
  const [page, setPage] = useState(1);
  const [choices, setChoices] = useState<Awaited<
    ReturnType<typeof getExperienceQuestions>
  > | null>(null);
  const [question, setQuestion] = useState<ExperienceQuestion | null>(null);
  const [answers, setAnswers] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [working, setWorking] = useState(false);
  const version = useRef(0);
  useEffect(() => {
    let active = true;
    getExperienceQuestions(page)
      .then((value) => {
        if (active) {
          setChoices(value);
          setError('');
        }
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : '問題一覧を取得できませんでした。',
          );
      });
    return () => {
      active = false;
      version.current += 1;
    };
  }, [page, retry]);
  async function choose(id: number) {
    if (
      working ||
      (answers.some((value) => value.trim()) &&
        !window.confirm(
          '問題を変えると、保存していない答えは消えます。変更しますか？',
        ))
    )
      return;
    const request = ++version.current;
    setWorking(true);
    busyRef.current = true;
    setError('');
    try {
      const next = await getExperienceQuestion(id);
      if (version.current !== request) return;
      setQuestion(next);
      setAnswers(next.sections.map(() => ''));
      onDirty(false);
    } catch (reason) {
      if (version.current === request)
        setError(
          reason instanceof Error
            ? reason.message
            : '問題を取得できませんでした。',
        );
    } finally {
      if (version.current === request) {
        setWorking(false);
        busyRef.current = false;
      }
    }
  }
  async function save() {
    if (!question || busyRef.current) return;
    if (!answers.some((value) => value.trim())) {
      setError('どこか1つは書いてください。');
      return;
    }
    busyRef.current = true;
    setWorking(true);
    setError('');
    try {
      const answer = await saveQuestionExperience(question, answers);
      onDirty(false);
      onSaved(answer);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : '保存できませんでした。',
      );
    } finally {
      busyRef.current = false;
      setWorking(false);
    }
  }
  return (
    <section aria-label="登録問題の経験記述">
      <p>
        管理者が登録した2級の経験記述問題を選びます。保存後に、採点を依頼できます。
      </p>
      {!choices && !error && <p role="status">問題一覧を読み込んでいます…</p>}
      {choices?.total === 0 && (
        <p>選択できる問題はありません。「ひな形から書く」も利用できます。</p>
      )}
      <div className="experience-form-actions">
        {choices?.items.map((item) => (
          <Button
            key={item.question_id}
            disabled={working}
            aria-pressed={question?.question_id === item.question_id}
            onClick={() => void choose(item.question_id)}
          >
            {item.title}
          </Button>
        ))}
      </div>
      {choices && choices.total > choices.per_page && (
        <div className="answer-history-pager">
          <Button
            disabled={page === 1 || working}
            onClick={() => setPage(page - 1)}
          >
            前の問題一覧
          </Button>
          <span>
            {page} / {Math.ceil(choices.total / choices.per_page)}
          </span>
          <Button
            disabled={page * choices.per_page >= choices.total || working}
            onClick={() => setPage(page + 1)}
          >
            次の問題一覧
          </Button>
        </div>
      )}
      {error && (
        <div role="alert">
          {error}
          <Button
            disabled={working}
            onClick={() => setRetry((value) => value + 1)}
          >
            再読み込み
          </Button>
        </div>
      )}
      {working && <p role="status">処理しています…</p>}
      {question && (
        <form
          className="experience-form"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <fieldset disabled={working}>
            <legend>{question.title}</legend>
            <QuestionPrompt
              question={{
                question_id: question.question_id,
                grade: 2,
                year: question.year,
                text: question.text,
                field: '',
                diagram: false,
                blanks: [],
              }}
            />
            <QuestionFigures figures={question.images} alt="経験記述問題の図" />
            {question.sections.map((section, index) => (
              <label className="dialog-field" key={section.blank_id}>
                {section.label}
                <span className="experience-form-hint">{section.hint}</span>
                <AutoTextarea
                  rows={3}
                  maxLength={5000}
                  value={answers[index] ?? ''}
                  onChange={(event) => {
                    setAnswers((current) =>
                      current.map((value, at) =>
                        at === index ? event.target.value : value,
                      ),
                    );
                    onDirty(true);
                  }}
                />
                <small>{answers[index]?.length ?? 0} / 5000文字</small>
              </label>
            ))}
            <div className="experience-form-actions">
              <Button type="submit" variant="primary" disabled={working}>
                {working ? '保存しています…' : '解答を保存する'}
              </Button>
            </div>
          </fieldset>
        </form>
      )}
      <Button disabled={working} onClick={onCancel}>
        やめる
      </Button>
    </section>
  );
}
