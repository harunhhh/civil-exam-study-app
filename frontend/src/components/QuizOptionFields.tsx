import { Button, Field, Select } from './ui';
import { useEffect, useRef, useState } from 'react';
import { countYearQuestions } from '../api/quiz';
import '../styles/quiz-count.css';

// 分野別・ランダム・復習の出題数の上限
const FIXED_MAX = 20;

/** ホームの設定画面と学習中の切り替えで同じ「出題形式」「出題数」を出す。 */
export default function QuizOptionFields({
  mode,
  live,
  disabled,
  grade,
  year: selectedYear,
  onExamTypeChange,
}: {
  mode: string;
  // 実DBにつながっているときだけ出題形式を選べる（サンプルには形式の情報がない）
  live: boolean;
  disabled: boolean;
  grade: number;
  /** Controlled year for non-native year pickers; omitted callers keep FormData compatibility. */
  year?: string;
  onExamTypeChange?: (examType: 'first' | 'second') => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const isYear = mode === 'year';
  // 年度別の上限は、同じフォームの年度のプルダウンと出題形式で決まる
  const [formYear, setYear] = useState('');
  const year = selectedYear ?? formYear;
  const [questionType, setQuestionType] = useState('');
  const [examType, setExamType] = useState<'second' | 'first'>('second');
  const [period, setPeriod] = useState('');
  const periods = grade === 1 ? ['A', 'B'] : ['前期', '後期'];
  const activePeriod = periods.includes(period) ? period : '';
  const [yearError, setYearError] = useState('');
  const [countReload, setCountReload] = useState(0);
  // 年度別の上限（数え終わるまでは null）
  const [yearMax, setYearMax] = useState<number | null>(null);
  // 年度別は最初は上限（全問）。null のあいだは上限を使う
  const [count, setCount] = useState<number | null>(isYear ? null : 10);

  // 同じフォームの年度のプルダウンが変わったら読み直す
  useEffect(() => {
    if (selectedYear !== undefined) return;
    const form = rootRef.current?.closest('form');
    if (!form) return;
    const read = () => {
      const select = form.elements.namedItem('year');
      setYear(select instanceof HTMLSelectElement ? select.value : '');
    };
    form.addEventListener('change', read);
    // 最初に選ばれている年度（学習中の切り替えは1つ目が選ばれている）
    void Promise.resolve().then(read);
    return () => form.removeEventListener('change', read);
  }, [selectedYear]);

  useEffect(() => {
    if (!isYear || !live || !year) return;
    let alive = true;
    const parsedYears = String(year)
      .split(',')
      .map((item) => Number(item.trim()))
      .filter((item) => Number.isFinite(item) && item > 0);
    const yearArg =
      parsedYears.length > 1 ? parsedYears : (parsedYears[0] ?? Number(year));
    void Promise.resolve()
      .then(() => {
        if (alive) setYearError('');
        return countYearQuestions(
          grade,
          yearArg,
          questionType || undefined,
          examType,
          examType === 'first' && activePeriod ? activePeriod : undefined,
        );
      })
      .then((total) => {
        if (!alive) return;
        setYearMax(total);
        // 年度や形式を変えたら、また全問から選び直す
        setCount(null);
      })
      .catch(() => {
        if (alive)
          setYearError(
            '問題数を取得できませんでした。通信状態を確認して再読み込みしてください。',
          );
      });
    return () => {
      alive = false;
      setYearMax(null);
    };
  }, [
    isYear,
    live,
    year,
    questionType,
    examType,
    activePeriod,
    grade,
    countReload,
  ]);

  const max = isYear && live ? (yearMax ?? 0) : FIXED_MAX;
  const value = Math.min(Math.max(count ?? max, 1), Math.max(max, 1));
  const tickIntervals = Math.min(max - 1, 4);
  const ticks = Array.from({ length: tickIntervals + 1 }, (_, index) =>
    tickIntervals > 0 ? 1 + Math.round((index * (max - 1)) / tickIntervals) : 1,
  );
  const waiting = isYear && live && !yearError && (!year || yearMax === null);

  return (
    <div ref={rootRef} className="quiz-option-fields">
      <Field as="div">
        試験種別
        <Select
          label="試験種別"
          name="exam_type"
          value={examType}
          disabled={disabled}
          onValueChange={(value) => {
            const next = value as 'first' | 'second';
            setExamType(next);
            if (next === 'first') {
              setQuestionType('choice');
            } else {
              setPeriod('');
              if (questionType === 'choice') {
                setQuestionType('');
              }
            }
            onExamTypeChange?.(next);
          }}
        >
          <option value="second">2次試験（記述・穴埋め）</option>
          <option value="first">1次試験（4択問題）</option>
        </Select>
      </Field>
      <Field as="div">
        区分
        {/* 区分は1次だけにあるので、試験種別で1次を選んだときだけ選べる */}
        <Select
          label="区分"
          name="period"
          value={activePeriod}
          disabled={disabled || examType !== 'first'}
          disabledReason={
            examType === 'first'
              ? undefined
              : '試験種別で「1次試験」を選ぶと選べます'
          }
          onValueChange={setPeriod}
        >
          <option value="">{periods.join('・')}</option>
          {periods.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </Select>
      </Field>
      {live && examType === 'second' && (
        <Field as="div">
          出題形式
          <Select
            label="出題形式"
            name="question_type"
            value={questionType}
            disabled={disabled}
            onValueChange={setQuestionType}
          >
            <option value="">すべて</option>
            <option value="fill_in">穴埋め</option>
            <option value="short_answer">短文記述</option>
          </Select>
        </Field>
      )}
      {live && examType === 'first' && (
        <Field as="div">
          出題形式
          <Select
            label="出題形式"
            name="question_type"
            value="choice"
            onValueChange={() => {}}
            disabled
          >
            <option value="choice">4択問題</option>
          </Select>
        </Field>
      )}
      <div className="dialog-field quiz-count">
        <span className="quiz-count-title">
          出題数
          <strong>
            {isYear && live && yearError
              ? '件数取得エラー'
              : waiting
                ? ''
                : max < 1
                  ? '問題がありません'
                  : value === max && isYear
                    ? `全問（${max}問）`
                    : `${value}問`}
          </strong>
        </span>
        {/* 送る値はこちら（スライダーが操作できないあいだも送れるように分けている） */}
        <input
          type="hidden"
          name="count"
          value={waiting || max < 1 ? '' : value}
        />
        {waiting ? (
          <p className="quiz-count-note">
            {year
              ? '問題の数を数えています…'
              : '年度を選ぶと出題数を選べます。'}
          </p>
        ) : (
          max >= 1 && (
            <>
              <input
                type="range"
                min={1}
                max={max}
                step={1}
                value={value}
                disabled={disabled || max === 1}
                aria-label="出題数"
                aria-valuetext={`${value}問`}
                onChange={(event) => setCount(Number(event.target.value))}
              />
              <div className="quiz-count-ticks" aria-hidden="true">
                {ticks.map((tick) => (
                  <span
                    key={tick}
                    style={{
                      left:
                        max === 1 ? '0%' : `${((tick - 1) / (max - 1)) * 100}%`,
                    }}
                  >
                    {tick}
                  </span>
                ))}
              </div>
            </>
          )
        )}
      </div>
      {isYear && live && yearError && (
        <p role="alert">
          {yearError}
          <Button
            type="button"
            variant="secondary"
            disabled={disabled}
            onClick={() => {
              setYearError('');
              setYearMax(null);
              setCountReload((value) => value + 1);
            }}
          >
            再読み込み
          </Button>
        </p>
      )}
    </div>
  );
}
