import { useEffect, useState } from 'react';
import { getRecordYears, searchQuestions } from '../../api/questionSearch';
import type { WorkspaceRecord } from '../../api/importWorkspace';
import { Button, Field, Select } from '../../components/ui';
import { formatEraYear } from '../../utils/era';
import { filterCandidates } from './mockRandomFill';
import type { ExamGrade } from './mockExamBuilder';

/**
 * 管理者の手間を減らすため、条件に合う問題からランダムに問題番号を埋める。
 * 年度は「いつから・いつまで」、分野は複数選べる。
 */
export default function MockExamRandomFill({
  grade,
  stage,
  fields,
  disabled,
  onFill,
}: {
  grade: ExamGrade;
  stage: '1' | '2';
  fields: { id: number; name: string }[];
  disabled: boolean;
  onFill: (candidates: WorkspaceRecord[], mode: 'empty' | 'all') => string;
}) {
  const [years, setYears] = useState<number[]>([]);
  const [fromYear, setFromYear] = useState('');
  const [toYear, setToYear] = useState('');
  const [fieldIds, setFieldIds] = useState<number[]>([]);
  const [mode, setMode] = useState<'empty' | 'all'>('empty');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    let active = true;
    getRecordYears()
      .then((all) => {
        if (!active) return;
        const list = [...all[stage === '1' ? 'first' : 'second'][grade]].sort(
          (a, b) => b - a,
        );
        setYears(list);
      })
      .catch(() => active && setMessage('年度を読み込めませんでした。'));
    return () => {
      active = false;
    };
  }, [grade, stage]);
  async function run() {
    setBusy(true);
    setMessage('');
    try {
      // 分野を選んだときは分野ごとに読み、選ばないときはすべての分野を読む
      const rows = fieldIds.length
        ? (
            await Promise.all(
              fieldIds.map((id) =>
                searchQuestions({ stage, grade, fieldId: String(id) }),
              ),
            )
          ).flat()
        : await searchQuestions({ stage, grade });
      const candidates = filterCandidates(rows, {
        fromYear: fromYear ? Number(fromYear) : null,
        toYear: toYear ? Number(toYear) : null,
        fieldIds,
      });
      setMessage(
        candidates.length
          ? onFill(candidates, mode)
          : '条件に合う問題がありません。年度や分野を広げてください。',
      );
    } catch (reason) {
      setMessage(
        reason instanceof Error
          ? reason.message
          : '問題を読み込めませんでした。',
      );
    } finally {
      setBusy(false);
    }
  }
  const locked = disabled || busy;
  return (
    <details className="quiz-card mock-random-fill">
      <summary>ランダムに問題を選ぶ（年度・分野でしぼる）</summary>
      <div className="mock-random-row">
        {(
          [
            ['いつから', fromYear, setFromYear],
            ['いつまで', toYear, setToYear],
          ] as const
        ).map(([label, value, setValue]) => (
          <Field as="div" key={label}>
            年度（{label}）
            <Select
              label={`年度（${label}）`}
              value={value}
              disabled={locked}
              onValueChange={setValue}
            >
              <option value="">指定なし</option>
              {years.map((year) => (
                <option key={year} value={String(year)}>
                  {formatEraYear(year)}
                </option>
              ))}
            </Select>
          </Field>
        ))}
      </div>
      <fieldset className="mock-random-fields" disabled={locked}>
        <legend>分野（複数選べます。選ばないときはすべて）</legend>
        {fields.map((field) => (
          <label key={field.id}>
            <input
              type="checkbox"
              checked={fieldIds.includes(field.id)}
              onChange={(event) =>
                setFieldIds((ids) =>
                  event.target.checked
                    ? [...ids, field.id]
                    : ids.filter((id) => id !== field.id),
                )
              }
            />
            {field.name}
          </label>
        ))}
      </fieldset>
      <fieldset className="mock-random-mode" disabled={locked}>
        <legend>埋める番号</legend>
        <label>
          <input
            type="radio"
            name="mock-random-mode"
            checked={mode === 'empty'}
            onChange={() => setMode('empty')}
          />
          空いている番号だけ
        </label>
        <label>
          <input
            type="radio"
            name="mock-random-mode"
            checked={mode === 'all'}
            onChange={() => setMode('all')}
          />
          すべて選び直す（経験記述は残す）
        </label>
      </fieldset>
      <div className="mock-actions">
        <Button
          variant="primary"
          type="button"
          disabled={locked}
          onClick={() => void run()}
        >
          {busy ? '問題を選んでいます…' : 'ランダムに選ぶ'}
        </Button>
      </div>
      {message && <p role="status">{message}</p>}
    </details>
  );
}
