import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyGradeSelection } from '../../src/pages/admin/bulkUserStudyStatus.ts';
const user = (id, targetGrade = null) => ({
  id,
  name: `学習者${id}`,
  role: 'learner',
  loginId: `user${id}@example.com`,
  deletedAt: null,
  isStudying: true,
  targetGrade,
  version: id,
});
test('1級・2級・両方・未選択を明示的に設定し、学習状況を保持する', async () => {
  for (const grade of ['1', '2', 'both', null]) {
    const calls = [],
      updated = [];
    const before = user(1, grade === null ? '1' : null);
    const result = await applyGradeSelection(
      [before],
      grade,
      async (u, value) => {
        calls.push({ id: u.id, version: u.version, value });
        return { ...u, targetGrade: value, version: u.version + 1 };
      },
      (u) => updated.push(u),
    );
    assert.deepEqual(calls, [{ id: 1, version: 1, value: grade }]);
    assert.equal(result.changed, 1);
    assert.equal(updated[0].isStudying, true);
    assert.equal(updated[0].targetGrade, grade);
    assert.equal(before.targetGrade, grade === null ? '1' : null);
  }
});
test('同じ級・未選択の人には変更を送らない', async () => {
  const result = await applyGradeSelection(
    [user(1, 'both'), user(2, 'both')],
    'both',
    async () => assert.fail('送信してはいけない'),
    () => assert.fail('更新してはいけない'),
  );
  assert.deepEqual(result.completed, [1, 2]);
  assert.equal(result.unchanged, 2);
  assert.equal(result.changed, 0);
  const cleared = await applyGradeSelection(
    [user(1, null)],
    null,
    async () => assert.fail('送信してはいけない'),
    () => {},
  );
  assert.equal(cleared.unchanged, 1);
});
test('級変更の競合で成功分を取り消さず、未完了の人を残す', async () => {
  const updated = [];
  const result = await applyGradeSelection(
    [user(1), user(2), user(3)],
    '2',
    async (u, grade) => {
      if (u.id === 2)
        throw Object.assign(new Error('更新が競合しました'), { status: 409 });
      return { ...u, targetGrade: grade };
    },
    (u) => updated.push(u.id),
  );
  assert.deepEqual(updated, [1, 3]);
  assert.deepEqual(result.completed, [1, 3]);
  assert.deepEqual(result.failures, [
    { id: 2, name: '学習者2', message: '更新が競合しました' },
  ]);
});
