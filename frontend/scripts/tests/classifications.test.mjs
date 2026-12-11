import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  getClassifications,
  saveSubfield,
  saveSubfieldOrder,
  deleteSubfield,
} from '../../src/api/classifications.ts';

const child = {
  subfield_id: 7,
  field_id: 2,
  name: '養生',
  theme: '施工',
  display_order: 3,
};
function response(body, status = 200) {
  return { ok: true, status, json: async () => body };
}

test('classification load fetches every page and retains themes, parent IDs and order', async (t) => {
  const paths = [];
  t.mock.method(globalThis, 'fetch', async (path) => {
    paths.push(path);
    if (path.includes('/subfields'))
      return response({ items: [child], total: 1 });
    return response({
      items: path.includes('page=1&')
        ? [{ field_id: 2, name: 'コンクリート', display_order: 1 }]
        : [{ field_id: 9, name: '土工', display_order: 4 }],
      total: 2,
    });
  });
  const result = await getClassifications();
  assert.deepEqual(
    result.fields.map((row) => row.id),
    [2, 9],
  );
  assert.deepEqual(result.subfields, [
    { id: 7, fieldId: 2, name: '養生', theme: '施工', order: 3 },
  ]);
  assert.ok(paths.includes('/api/admin/fields?page=2&per_page=100'));
});
test('creating and renaming a subfield retains its theme and parent and uses correct endpoints', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    calls.push({ path, ...options, payload: JSON.parse(options.body) });
    return response(child);
  });
  const draft = { fieldId: 2, name: ' 養生 ', theme: ' 施工 ', order: 3 };
  assert.equal((await saveSubfield(draft)).id, 7);
  await saveSubfield(draft, 7);
  assert.deepEqual(
    calls.map((row) => [row.path, row.method]),
    [
      ['/api/admin/subfields', 'POST'],
      ['/api/admin/subfields/7', 'PUT'],
    ],
  );
  assert.deepEqual(calls[1].payload, {
    field_id: 2,
    name: '養生',
    theme: '施工',
    display_order: 3,
  });
  assert.equal(draft.theme, ' 施工 ');
});
test('subfield order is saved only within the selected parent', async (t) => {
  let request;
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    request = { path, payload: JSON.parse(options.body) };
    return response({ items: [child] });
  });
  const result = await saveSubfieldOrder(2, [7, 8]);
  assert.deepEqual(request, {
    path: '/api/admin/subfields/order',
    payload: { field_id: 2, subfield_ids: [7, 8] },
  });
  assert.equal(result[0].fieldId, 2);
});
test('deletion errors are propagated so used classifications are not silently removed', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: false,
    status: 400,
    json: async () => ({
      detail: '削除済みの問題が使っている小分類は削除できません。',
    }),
  }));
  await assert.rejects(deleteSubfield(7), /削除済みの問題/);
});
