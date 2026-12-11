import assert from 'node:assert/strict';
import { test } from 'node:test';
import { workspaceProduction } from '../workspace-test-helpers.mjs';
import { manualCandidate } from '../../src/pages/admin/importWorkspaceDraft.ts';

const page = workspaceProduction();
for (const otherStage of ['first', 'second']) {
  test(`二次保存時は${otherStage === 'first' ? '一次を重複扱いせず' : '二次の重複を拒否し'}、送信前に判定する`, async () => {
    const candidate = manualCandidate([]);
    const other = globalThis.structuredClone(candidate);
    other.key = 'other';
    if (otherStage === 'first') other.first_exam = { id: 1 };
    let error = '';
    let confirmed = false;
    let sent = false;
    await page.fn('register', {
      candidate,
      question: candidate.question,
      registered: false,
      data: { candidates: [candidate, other] },
      prepareCandidate: (row) => row,
      formatOf: () => 'fill_in',
      messageOf: (reason) => reason.message,
      setError: (value) => {
        error = value;
      },
      window: {
        confirm: () => {
          confirmed = true;
          return false;
        },
      },
      run: () => {
        sent = true;
      },
    })();
    assert.equal(confirmed, otherStage === 'first');
    assert.equal(sent, false);
    if (otherStage === 'first') assert.equal(error, '');
    else assert.match(error, /同じ級・年度・問題番号/);
  });
}
