import { useEffect, useRef, useState } from 'react';
import type { ApiFilters } from '../api/quiz';
import { firstPeriods } from '../api/questionSearch';
import { fieldChoiceGroups, parseFieldChoice } from './filterOptions';
import {
  Button,
  DialogHeader,
  Field,
  FilterSelect,
  groupFilterYears,
  Select,
} from './ui';
export default function QuestionBrowseLauncher({
  getFilters,
  onBrowse,
}: {
  getFilters: (
    grade: number,
    examType?: 'first' | 'second',
  ) => Promise<ApiFilters>;
  onBrowse: (query: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [examType, setExamType] = useState<'second' | 'first'>('second');
  const [period, setPeriod] = useState('');
  const [grade, setGrade] = useState(2);
  // 1次の区分は、1級は A・B、2級は 前期・後期。級に合わない区分は送らない
  const periods = firstPeriods(String(grade));
  const activePeriod = periods.includes(period) ? period : '';
  const [mode, setMode] = useState('field');
  const [selection, setSelection] = useState('');
  const [filters, setFilters] = useState<ApiFilters | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!open) return;
    let active = true;
    getFilters(grade, examType === 'first' ? 'first' : undefined)
      .then((value) => {
        if (active) setFilters(value);
      })
      .catch((e) => {
        if (active)
          setError(
            e instanceof Error ? e.message : '条件を取得できませんでした。',
          );
      });
    return () => {
      active = false;
    };
  }, [open, grade, examType, retry, getFilters]);
  // 分野別は、分野の中の小分類も選べる（値は「分野名」か「分野名::小分類ID」）
  const fieldGroups = fieldChoiceGroups(
    filters?.fields ?? [],
    (filters?.subfields ?? []).map((subfield) => ({
      field: subfield.field,
      key: String(subfield.subfield_id),
      name: subfield.name,
    })),
  );
  const options =
    mode === 'field'
      ? fieldGroups.flatMap((group) =>
          group.options.map((option) => option.value),
        )
      : (filters?.years ?? []).map(String);
  const selected = options.includes(selection) ? selection : (options[0] ?? '');
  const fieldChoice = parseFieldChoice(selected);
  return (
    <section className="home-browse-card" aria-labelledby="browse-launch-title">
      <h2 id="browse-launch-title">問題閲覧</h2>
      <p>問題・答え・解説を見ながら確認できます。</p>
      <Button
        type="button"
        onClick={() => {
          setFilters(null);
          setError('');
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        問題閲覧
      </Button>
      <dialog
        ref={dialog}
        className="learning-dialog"
        aria-labelledby="browse-conditions-title"
        onClose={() => setOpen(false)}
      >
        <DialogHeader
          titleId="browse-conditions-title"
          title="閲覧する問題を選ぶ"
          closeLabel="閉じる"
          onClose={() => dialog.current?.close()}
        />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!filters || !selected || error) return;
            const params = new URLSearchParams({
              grade: String(grade),
              mode,
              [mode]: mode === 'field' ? fieldChoice.field : selected,
              ...(mode === 'field' && fieldChoice.subfield
                ? { subfield_id: fieldChoice.subfield }
                : {}),
              ...(examType === 'first' ? { exam_type: 'first' } : {}),
              ...(examType === 'first' && activePeriod
                ? { period: activePeriod }
                : {}),
            });
            dialog.current?.close();
            onBrowse(params.toString());
          }}
        >
          <Field as="div">
            試験種別
            <Select
              label="試験種別"
              value={examType}
              onValueChange={(value) => {
                setExamType(value as 'second' | 'first');
                setPeriod('');
                setFilters(null);
                // 選んでいた分野・年度は、読み直した条件にあればそのまま残す
                setError('');
              }}
            >
              <option value="second">2次試験（記述・穴埋め）</option>
              <option value="first">1次試験（4択問題）</option>
            </Select>
          </Field>
          <Field as="div">
            区分
            {/* 区分は1次だけにあるので、試験種別で1次を選んだときだけ選べる */}
            <div
              title={
                examType === 'first'
                  ? undefined
                  : '試験種別で「1次試験」を選ぶと選べます'
              }
            >
              <Select
                label="区分"
                value={activePeriod}
                disabled={examType !== 'first'}
                onValueChange={setPeriod}
              >
                <option value="">{periods.join('・')}</option>
                {periods.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </Select>
            </div>
          </Field>
          <Field as="div">
            級
            <Select
              label="級"
              value={grade}
              onValueChange={(value) => {
                setGrade(Number(value));
                setPeriod('');
                setFilters(null);
                setSelection('');
                setError('');
              }}
            >
              <option value={2}>2級</option>
              <option value={1}>1級</option>
            </Select>
          </Field>
          <Field as="div">
            閲覧方法
            <Select
              label="閲覧方法"
              value={mode}
              onValueChange={(value) => {
                setMode(value);
                setSelection('');
              }}
            >
              <option value="field">分野別</option>
              <option value="year">年度別</option>
            </Select>
          </Field>
          {mode === 'field' ? (
            <FilterSelect
              label="分野"
              value={selected}
              onChange={setSelection}
              disabled={!filters || Boolean(error)}
              options={[]}
              groups={fieldGroups}
              searchLabel="分野・小分類の名前で検索"
              emptyLabel="条件に合う分野はありません。"
            />
          ) : (
            <FilterSelect
              label="年度"
              value={selected}
              onChange={setSelection}
              disabled={!filters || Boolean(error)}
              options={[]}
              groups={groupFilterYears(filters?.years ?? [])}
              searchLabel="年度で検索"
              emptyLabel="条件に合う年度はありません。"
            />
          )}
          {!filters && !error && <p role="status">条件を読み込んでいます…</p>}
          {filters && !options.length && (
            <p role="status">閲覧できる問題がありません。</p>
          )}
          {error && (
            <p role="alert">
              {error}
              <Button
                type="button"
                onClick={() => {
                  setError('');
                  setFilters(null);
                  setRetry((n) => n + 1);
                }}
              >
                再読み込み
              </Button>
            </p>
          )}
          <Button
            variant="primary"
            className="dialog-submit"
            type="submit"
            disabled={!filters || !selected || Boolean(error)}
          >
            進む
          </Button>
        </form>
      </dialog>
    </section>
  );
}
