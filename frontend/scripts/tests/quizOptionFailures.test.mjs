import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { production } from '../ast-test-helpers.mjs';
const p = production('components/QuizOptionFields.tsx');
test('period choices follow grade and do not leak across a grade change', () => {
  assert.deepEqual(p.variable('periods', { grade: 1 }), ['A', 'B']);
  const periods = p.variable('periods', { grade: 2 });
  assert.deepEqual(periods, ['前期', '後期']);
  assert.equal(p.variable('activePeriod', { periods, period: 'A' }), '');
  assert.equal(p.variable('activePeriod', { periods, period: '後期' }), '後期');
});
test('year count failure is distinct from a valid zero count', async () => {
  const c = {
    isYear: true,
    live: true,
    year: '2025',
    grade: 2,
    questionType: 'choice',
    examType: 'first',
    activePeriod: '前期',
    yearMax: null,
    yearError: '',
    countYearQuestions: async () => {
      throw Error('offline');
    },
    setYearError: (v) => {
      c.yearError = v;
    },
    setYearMax: (v) => {
      c.yearMax = v;
    },
    setCount: () => {},
  };
  const effect = p.nodes.find(
    (n) =>
      p.ts.isCallExpression(n) &&
      n.expression.getText(p.source) === 'useEffect' &&
      n.arguments[0]?.getText(p.source).includes('countYearQuestions('),
  );
  const cleanup = p.evaluate(effect.arguments[0], c)();
  await setImmediate();
  assert.match(c.yearError, /再読み込み/);
  assert.equal(c.yearMax, null);
  assert.equal(p.variable('waiting', c), false);
  cleanup();
});

test('共通年度pickerの状態を優先し、従来のnativeフォーム値も利用できる', () => {
  assert.equal(
    p.variable('year', { selectedYear: '2026', formYear: '' }),
    '2026',
  );
  assert.equal(
    p.variable('year', { selectedYear: undefined, formYear: '2025' }),
    '2025',
  );
  assert.equal(p.variable('year', { selectedYear: '', formYear: '2025' }), '');
});

test('制御された年度がある間はnativeのyear欄を探さない', () => {
  const effect = p.nodes.find(
    (n) =>
      p.ts.isCallExpression(n) &&
      n.expression.getText(p.source) === 'useEffect' &&
      n.arguments[0]?.getText(p.source).includes("namedItem('year')"),
  );
  let touched = false;
  p.evaluate(effect.arguments[0], {
    selectedYear: '2026',
    rootRef: {
      get current() {
        touched = true;
        throw Error('native year is absent');
      },
    },
  })();
  assert.equal(touched, false);
});
