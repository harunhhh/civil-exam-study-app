import assert from 'node:assert/strict';
import {
  getFeedbackDeliveries,
  getFeedbackDelivery,
  confirmFeedbackDelivery,
} from '../../src/api/mockExamAttempts.ts';
import { getAnnouncements } from '../../src/api/announcements.ts';
const calls = [];
globalThis.fetch = async (url, options) => {
  calls.push({ url, options });
  return new globalThis.Response(
    JSON.stringify({ items: [], total: 0, unread_count: 0 }),
    { status: 200 },
  );
};
await getFeedbackDeliveries(2, true);
assert.ok(
  calls
    .at(-1)
    .url.endsWith('/peer-reviews/feedback-deliveries?page=2&unread_only=true'),
);
await getFeedbackDelivery('question:4:batch');
assert.ok(
  calls.at(-1).url.endsWith('/feedback-deliveries/question%3A4%3Abatch'),
);
await confirmFeedbackDelivery('question:4:batch', [
  {
    feedback_kind: 'question',
    feedback_id: 9,
    reviewed_at: '2026-10-29T03:00:00Z',
  },
]);
assert.equal(calls.at(-1).options.method, 'POST');
assert.deepEqual(JSON.parse(calls.at(-1).options.body), {
  items: [
    { kind: 'question', id: 9, expected_reviewed_at: '2026-10-29T03:00:00Z' },
  ],
});
await getAnnouncements(true, 1, false, true, 'expired');
assert.ok(
  calls
    .at(-1)
    .url.endsWith(
      '/admin/announcements?page=1&linked_only=true&linked_status=expired',
    ),
);
globalThis.console.log('feedback delivery and linked-question API passed');
