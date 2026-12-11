import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getExamDates, saveExamDate } from '../../src/api/examDates.ts';

test('admin list retains each grade and version across pages for later editing', async (t) => {
  const first = Array.from({ length: 100 }, (_, i) => ({
    exam_date_id: i + 1,
    name: `試験${i}`,
    exam_date: '2026-11-15',
    grade: i % 2 ? '2' : '1',
    version: 4,
  }));
  const paths = [];
  t.mock.method(globalThis, 'fetch', async (path) => {
    paths.push(path);
    return {
      ok: true,
      json: async () => ({
        items: path.includes('page=1&')
          ? first
          : [
              {
                exam_date_id: 101,
                name: '共通',
                exam_date: '2026-12-01',
                grade: null,
                version: 2,
              },
            ],
        total: 101,
      }),
    };
  });
  const rows = await getExamDates();
  assert.equal(rows.length, 101);
  assert.equal(rows[0].grade, '1');
  assert.equal(rows[1].grade, '2');
  assert.equal(rows[100].grade, null);
  assert.equal(rows[0].version, 4);
  assert.deepEqual(paths, [
    '/api/admin/exam-dates?page=1&per_page=100',
    '/api/admin/exam-dates?page=2&per_page=100',
  ]);
});

test('create sends all grade values and adopts the canonical saved response', async (t) => {
  for (const grade of ['1', '2', null]) {
    const mock = t.mock.method(globalThis, 'fetch', async (path, options) => {
      assert.equal(path, '/api/admin/exam-dates');
      assert.equal(options.method, 'POST');
      assert.deepEqual(JSON.parse(options.body), {
        name: '試験',
        exam_date: '2026-11-15',
        grade,
      });
      return {
        ok: true,
        json: async () => ({
          exam_date_id: 8,
          name: '確定した試験名',
          exam_date: '2026-11-15',
          grade,
          version: 1,
        }),
      };
    });
    const row = await saveExamDate(
      { name: ' 試験 ', date: '2026-11-15', grade },
      null,
    );
    assert.equal(row.grade, grade);
    assert.equal(row.name, '確定した試験名');
    assert.equal(row.version, 1);
    mock.mock.restore();
  }
});

test('editing just the name retains the loaded grade and sends the version; common clears it explicitly', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    calls.push({
      path,
      method: options.method,
      body: JSON.parse(options.body),
    });
    return {
      ok: true,
      json: async () => ({
        exam_date_id: 8,
        name: '変更',
        exam_date: '2026-11-15',
        grade: JSON.parse(options.body).grade,
        version: 5,
      }),
    };
  });
  const row = await saveExamDate(
    { name: '変更', date: '2026-11-15', grade: '2' },
    8,
    4,
  );
  assert.equal(row.grade, '2');
  assert.deepEqual(calls[0], {
    path: '/api/admin/exam-dates/8',
    method: 'PUT',
    body: { name: '変更', exam_date: '2026-11-15', grade: '2', version: 4 },
  });
  await saveExamDate({ name: '変更', date: '2026-11-15', grade: null }, 8, 5);
  assert.equal(calls[1].body.grade, null);
});

test('conflict rejects without rewriting the input or its grade', async (t) => {
  const draft = { name: '保持', date: '2026-11-15', grade: '1' };
  const before = { ...draft };
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: false,
    status: 409,
    json: async () => ({ detail: 'ほかの人が先に保存しました。' }),
  }));
  await assert.rejects(saveExamDate(draft, 1, 2), /ほかの人/);
  assert.deepEqual(draft, before);
});
