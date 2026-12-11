// Browser-only form contract fixture; never imported by the app.
import { createElement, useState } from 'react';
import { createRoot } from 'react-dom/client';
import QuizOptionFields from '../../src/components/QuizOptionFields';
import {
  Button,
  FilterSelect,
  Select,
  groupFilterYears,
} from '../../src/components/ui';
import { readQuizOptions } from '../../src/pages/learner/quizOptions';
import '../../src/styles/theme.css';
import '../../src/styles/global.css';

declare global {
  interface Window {
    quizFormProbe?: {
      values: Record<string, FormDataEntryValue>;
      options: ReturnType<typeof readQuizOptions>;
    };
  }
}
export function mountQuizOptionsProbe(container: HTMLElement) {
  function Probe() {
    const [year, setYear] = useState('');
    const [grade, setGrade] = useState('2');
    const [disabled, setDisabled] = useState(false);
    const [legacyYear, setLegacyYear] = useState(false);
    return (
      <main style={{ padding: 16, maxWidth: '100%' }}>
        <label>
          <input
            type="checkbox"
            checked={disabled}
            onChange={(event) => setDisabled(event.target.checked)}
          />
          条件を無効にする
        </label>
        <label>
          <input
            type="checkbox"
            checked={legacyYear}
            onChange={(event) => setLegacyYear(event.target.checked)}
          />
          従来の年度selectを使う
        </label>
        <Select label="確認する級" value={grade} onValueChange={setGrade}>
          <option value="1">1級</option>
          <option value="2">2級</option>
        </Select>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            window.quizFormProbe = {
              values: Object.fromEntries(data.entries()),
              options: readQuizOptions(data),
            };
          }}
        >
          {legacyYear ? (
            <label>
              従来の年度
              <select
                name="year"
                value={year}
                onChange={(event) => setYear(event.target.value)}
              >
                <option value="">未選択</option>
                <option value="2025">2025</option>
                <option value="2026">2026</option>
              </select>
            </label>
          ) : (
            <FilterSelect
              label="年度"
              value={year}
              onChange={setYear}
              options={[{ value: '', label: '未選択' }]}
              groups={groupFilterYears([2025, 2026])}
            />
          )}
          <QuizOptionFields
            mode="year"
            live
            disabled={disabled}
            grade={Number(grade)}
            year={legacyYear ? undefined : year}
          />
          <Button type="submit">フォーム値を確認</Button>
        </form>
      </main>
    );
  }
  const root = createRoot(container);
  root.render(createElement(Probe));
  return () => root.unmount();
}
