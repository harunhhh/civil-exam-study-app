import assert from 'node:assert/strict';
import { URL } from 'node:url';
import { test } from 'node:test';
import { getMyRecords } from '../../src/api/progress.ts';

test('history restarts after concurrent insertion and returns each row once', async (t) => {
  const rows = Array.from({ length: 101 }, (_, i) => ({
    grade: 2,
    year: 2025,
    field: String(i),
    answered_at: '2026-10-29T00:00:00Z',
    is_correct: i !== 99,
  }));
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (path) => {
    const page = Number(new URL(path, 'http://test').searchParams.get('page'));
    if (++calls === 2) rows.unshift({ ...rows[0], field: 'new' });
    return {
      ok: true,
      json: async () => ({
        items: rows.slice((page - 1) * 100, page * 100),
        total: rows.length,
      }),
    };
  });
  const result = await getMyRecords();
  assert.equal(calls, 4);
  assert.equal(result.length, 102);
  assert.equal(result.filter((r) => r.field === '99').length, 1);
  assert.equal(result.filter((r) => r.field === 'new').length, 1);
});
test('continuous updates fail clearly after a bounded retry', async (t) => {
  let calls = 0;
  const row = {
    grade: 2,
    year: 2025,
    field: 'fake',
    answered_at: '2026-10-29T00:00:00Z',
    is_correct: true,
  };
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({
      items: Array.from({ length: 100 }, () => row),
      total: 101 + calls++,
    }),
  }));
  await assert.rejects(getMyRecords(), /再読み込み/);
  assert.equal(calls, 6);
});
test('getMyRecords excludes pending (is_correct: null) rows from mypage stats while respecting pagination total', async (t) => {
  const rows = [
    {
      grade: 2,
      year: 2025,
      field: '土工',
      answered_at: '2026-10-29T00:00:00Z',
      is_correct: true,
    },
    {
      grade: 2,
      year: 2025,
      field: '土工',
      answered_at: '2026-10-29T00:00:00Z',
      is_correct: false,
    },
    {
      grade: 2,
      year: 2025,
      field: 'コンクリート',
      answered_at: '2026-10-29T00:00:00Z',
      is_correct: null,
    },
  ];
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    json: async () => ({
      items: rows,
      total: rows.length,
    }),
  }));
  const result = await getMyRecords();
  assert.equal(result.length, 2);
  assert.deepEqual(
    result.map((r) => [r.field, r.answered, r.correct]),
    [
      ['土工', 1, 1],
      ['土工', 1, 0],
    ],
  );
});
