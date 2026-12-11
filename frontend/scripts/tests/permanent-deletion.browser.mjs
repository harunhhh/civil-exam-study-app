/* global process, console, URL, setTimeout, document */
import assert from 'node:assert/strict';
import { test } from 'node:test';
let chromium;
try {
  ({ chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright'));
} catch (error) {
  // playwright が入っていない PC では飛ばす。場所を指定したのに無いときは設定の誤りなので落とす。
  if (process.env.PLAYWRIGHT_MODULE || error?.code !== 'ERR_MODULE_NOT_FOUND')
    throw error;
}
if (!chromium) {
  await test(
    'permanent-deletion browser',
    { skip: 'playwright が入っていない' },
    () => {},
  );
  // 飛ばした結果が node --test に届いてから終わる。
  await new Promise((resolve) => setTimeout(resolve, 0));
  process.exit(0);
}
(async () => {
  const b = await chromium.launch({ headless: true });
  const results = [];
  for (const width of [1440, 390])
    for (const target of [
      { kind: 'announcements', url: '/admin/announcements' },
      { kind: 'mock-exams', url: '/admin/mock-exams' },
      { kind: 'reports', url: '/admin/reports' },
    ]) {
      console.log('Checking', width, target.kind);
      const context = await b.newContext({ viewport: { width, height: 1000 } });
      const page = await context.newPage();
      const errors = [],
        unknown = [];
      page.on('pageerror', (e) => errors.push(e.message));
      let deleted = false,
        deletes = 0,
        previewCount = 0,
        block = false,
        fail = false;
      const notice = {
        announcement_id: 77,
        title: '削除するお知らせ',
        content: '検証本文',
        target_audience: 'all',
        question_ids: [],
        mock_exam_ids: [],
        mock_exams: [],
        created_at: '2026-11-13T00:00:00Z',
        starts_at: null,
        expires_at: null,
        deleted_at: '2026-11-13T01:00:00Z',
        published_at: null,
        status: 'deleted',
        version: 1,
      };
      const exam = {
        mock_exam_id: 77,
        title: '削除する模擬試験',
        grade: '2',
        exam_stage: '2',
        grading_mode: 'individual',
        time_limit_minutes: 30,
        question_ids: [],
        question_summaries: [],
        reviewer_user_id: null,
        is_published: false,
        updated_at: '2026-11-13T00:00:00Z',
        sections: [],
      };
      const report = {
        report_id: 77,
        question_id: 88,
        exam_type: 'second',
        question_title: '検証問題',
        content: '修正する内容',
        status: 'open',
        reported_at: '2026-11-13T00:00:00Z',
      };
      await page.route('**/*', async (route) => {
        const u = new URL(route.request().url());
        if (!u.pathname.startsWith('/api/')) return route.continue();
        const path = u.pathname;
        let data;
        if (path.startsWith('/api/admin/deleted-records/')) {
          assert.equal(path, `/api/admin/deleted-records/${target.kind}/77`);
          if (route.request().method() === 'DELETE') {
            deletes++;
            assert.equal(route.request().postDataJSON().confirmation, true);
            assert.equal(
              route.request().postDataJSON().fingerprint,
              'a'.repeat(64),
            );
            await new Promise((r) => setTimeout(r, 300));
            if (fail)
              return route.fulfill({
                status: 503,
                json: { detail: '完全削除できませんでした。' },
              });
            deleted = true;
            return route.fulfill({ json: { deleted: true } });
          }
          previewCount++;
          data = {
            title: '検証対象77',
            fingerprint: 'a'.repeat(64),
            related: [{ label: '対象', count: 1 }],
            retained: [{ label: '残す解答', count: 1 }],
            blockers: block ? ['参照中の記録があります。'] : [],
          };
        } else if (path === '/api/auth/me')
          data = {
            id: 1,
            name: '検証管理者',
            email: 'admin@example.invalid',
            role: 'admin',
          };
        else if (path === '/api/auth/email-domain')
          data = { domain: 'example.invalid' };
        else if (path === '/api/exam-dates/next') data = null;
        else if (path === '/api/announcements')
          data = { items: [], page: 1, has_more: false };
        else if (path === '/api/admin/announcements')
          data = {
            items:
              u.searchParams.get('deleted') === 'true' && !deleted
                ? [notice]
                : [],
            page: 1,
            has_more: false,
          };
        else if (path === '/api/admin/mock-exams')
          data = { items: !deleted ? [exam] : [], has_more: false };
        else if (path === '/api/admin/reports')
          data = {
            items: target.kind === 'reports' && !deleted ? [report] : [],
            total: target.kind === 'reports' && !deleted ? 1 : 0,
          };
        else if (path === '/api/admin/experience-formats') data = [];
        else if (path === '/api/admin/import-workspace/record-years')
          data = { first: { 1: [], 2: [] }, second: { 1: [], 2: [] } };
        else if (['/api/admin/fields', '/api/admin/subfields'].includes(path))
          data = { items: [], total: 0 };
        else if (path === '/api/admin/import-workspace/records')
          data = { items: [], total: 0 };
        else if (/questions/.test(path))
          data = { items: [], total: 0, has_more: false };
        else {
          unknown.push(path);
          return route.fulfill({
            status: 404,
            json: { detail: 'fixture endpoint' },
          });
        }
        return route.fulfill({ json: data });
      });
      await page.goto(
        (process.env.APP_URL || 'http://127.0.0.1:5173') + target.url,
      );
      if (target.kind === 'announcements') {
        try {
          await page
            .getByRole('tab', { name: '削除済み', exact: true })
            .click({ timeout: 10000 });
        } catch (e) {
          console.log('Errors', errors, 'Unknown', unknown);
          throw e;
        }
      }
      const first = page
        .getByRole('button', { name: '完全削除', exact: true })
        .first();
      await first.waitFor();
      // Opening and cancellation do not delete.
      await first.click();
      await page.getByText('検証対象77', { exact: true }).waitFor();
      const dialog = page.getByRole('dialog');
      assert.equal(await dialog.locator('input').count(), 0);
      assert.equal(deletes, 0);
      await dialog
        .getByRole('button', { name: 'キャンセル', exact: true })
        .click();
      assert.equal(deletes, 0);
      // A blocker prevents confirmation.
      block = true;
      await first.click();
      await dialog.getByText('参照中の記録があります。').waitFor();
      assert(
        await dialog
          .getByRole('button', { name: 'この1件を完全削除する' })
          .isDisabled(),
      );
      await dialog
        .getByRole('button', { name: 'キャンセル', exact: true })
        .click();
      block = false;
      // A failed deletion leaves the item and requires a fresh preview.
      fail = true;
      await first.click();
      await dialog.getByText('検証対象77', { exact: true }).waitFor();
      await dialog
        .getByRole('button', { name: 'この1件を完全削除する' })
        .click();
      await dialog
        .getByText('完全削除できませんでした。', { exact: true })
        .waitFor();
      assert.equal(deleted, false);
      assert.equal(deletes, 1);
      assert.equal(
        await dialog
          .getByRole('button', { name: 'この1件を完全削除する' })
          .count(),
        0,
      );
      fail = false;
      await dialog
        .getByRole('button', { name: '再読み込み', exact: true })
        .click();
      await dialog.getByText('検証対象77', { exact: true }).waitFor();
      if (process.env.SCREENSHOT_DIR)
        await page.screenshot({
          path: `${process.env.SCREENSHOT_DIR}/delete-${target.kind}-${width}.png`,
          fullPage: true,
        });
      await dialog
        .getByRole('button', { name: 'この1件を完全削除する' })
        .evaluate((button) => {
          button.click();
          button.click();
        });
      assert(
        await dialog
          .getByRole('button', { name: 'キャンセル', exact: true })
          .isDisabled(),
      );
      await page.waitForFunction(
        () => document.querySelectorAll('dialog[open]').length === 0,
      );
      assert.equal(deletes, 2);
      assert.equal(deleted, true);
      await first.waitFor({ state: 'detached' });
      assert.deepEqual(errors, []);
      assert.deepEqual(unknown, []);
      results.push({
        width,
        kind: target.kind,
        previewCount,
        deletes,
        errors,
        unknown,
      });
      await context.close();
    }
  console.log(JSON.stringify(results));
  await b.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
