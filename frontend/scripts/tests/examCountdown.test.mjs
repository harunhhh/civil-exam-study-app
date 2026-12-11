import assert from 'node:assert/strict';
import { test } from 'node:test';
import { examDaysRemaining } from '../../src/utils/examCountdown.ts';
test('countdown follows Japanese midnight even before UTC midnight', () => {
  assert.equal(
    examDaysRemaining('2026-10-28', new Date('2026-10-27T14:59:59Z')),
    1,
  );
  assert.equal(
    examDaysRemaining('2026-10-28', new Date('2026-10-27T15:00:00Z')),
    0,
  );
  assert.equal(
    examDaysRemaining('2026-10-27', new Date('2026-10-27T15:00:00Z')),
    -1,
  );
});
test('calendar days include leap days and year boundaries', () => {
  assert.equal(
    examDaysRemaining('2028-03-01', new Date('2028-02-28T03:00:00Z')),
    2,
  );
  assert.equal(
    examDaysRemaining('2027-01-01', new Date('2026-12-31T14:59:59Z')),
    1,
  );
});
