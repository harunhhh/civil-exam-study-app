import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sharesWordBank } from '../../src/pages/learner/sharedWordBank.ts';

const blank = (blank_id, choices) => ({
  blank_id,
  label: String(blank_id),
  choices,
});

test('shared word bank only for two or more blanks with the same choices', () => {
  // 並び順が違っても同じ語群なら1回だけ並べる
  assert.equal(
    sharesWordBank([
      blank(1, ['架空A', '架空B']),
      blank(2, ['架空B', '架空A']),
    ]),
    true,
  );
  assert.equal(sharesWordBank([blank(1, ['架空A', '架空B'])]), false);
  assert.equal(
    sharesWordBank([blank(1, ['架空A']), blank(2, ['架空C'])]),
    false,
  );
  // 記入式（choices が null）が混じるときは今までの表示
  assert.equal(sharesWordBank([blank(1, ['架空A']), blank(2, null)]), false);
});
