import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  fromJstInput,
  toJstInput,
  noticePeriod,
} from '../../src/utils/announcementPeriod.ts';
import {
  getAnnouncements,
  deleteAnnouncement,
  restoreAnnouncement,
} from '../../src/api/announcements.ts';
test('Japanese display/input is independent of terminal timezone and crosses dates correctly', () => {
  assert.equal(fromJstInput('2030-01-01T00:00'), '2029-12-31T15:00:00.000Z');
  assert.equal(toJstInput('2029-12-31T15:00:00Z'), '2030-01-01T00:00');
  assert.equal(toJstInput('2030-01-01T00:00:00-05:00'), '2030-01-01T14:00');
  assert.equal(fromJstInput(''), null);
  assert.equal(toJstInput(null), '');
  assert.throws(() => fromJstInput('2030-02-30T12:00'), /正しい日時/);
  assert.throws(() => fromJstInput('invalid'), /正しい日時/);
});
test('period validation distinguishes new deliveries from changing historical display periods', () => {
  assert.throws(
    () => noticePeriod('2030-01-02T12:00', '2030-01-02T12:00'),
    /表示終了/,
  );
  assert.throws(
    () =>
      noticePeriod(
        '',
        '2020-01-01T12:00',
        true,
        Date.parse('2026-10-28T00:00Z'),
      ),
    /現在より後/,
  );
  assert.doesNotThrow(() => noticePeriod('', '2020-01-01T12:00', false));
  assert.deepEqual(noticePeriod('', ''), { starts_at: null, expires_at: null });
});
test('trash queries and versioned mutations preserve their separate intent', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    calls.push({ path, options });
    return {
      ok: true,
      status: options.method === 'DELETE' ? 204 : 200,
      json: async () => ({ items: [], has_more: false }),
    };
  });
  await getAnnouncements(true, 2, true);
  await getAnnouncements(false, 1, true);
  await deleteAnnouncement(7, 3);
  await restoreAnnouncement(7, 4);
  await getAnnouncements(true, 1, false, false, 'all', true);
  await getAnnouncements(true, 1, false, false, 'all', false);
  await getAnnouncements(true, 1, true, false, 'all', true);
  assert.equal(calls[0].path, '/api/admin/announcements?page=2&deleted=true');
  assert.equal(calls[4].path, '/api/admin/announcements?page=1&ended=true');
  assert.equal(calls[5].path, '/api/admin/announcements?page=1&ended=false');
  // 削除済みの一覧には ended を付けない
  assert.equal(calls[6].path, '/api/admin/announcements?page=1&deleted=true');
  assert.equal(calls[1].path, '/api/announcements?page=1');
  assert.equal(calls[2].path, '/api/admin/announcements/7?version=3');
  assert.equal(calls[2].options.method, 'DELETE');
  assert.equal(calls[3].path, '/api/admin/announcements/7/restore');
  assert.deepEqual(JSON.parse(calls[3].options.body), { version: 4 });
});
