/* global process, console, URL, document, innerWidth, setTimeout */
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
    'notice-followup browser',
    { skip: 'playwright が入っていない' },
    () => {},
  );
  // 飛ばした結果が node --test に届いてから終わる。
  await new Promise((resolve) => setTimeout(resolve, 0));
  process.exit(0);
}
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE,
  headless: true,
  args: ['--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const errors = [];
page.on('pageerror', (error) => {
  errors.push(error.message);
  console.error(error.stack);
});
let deleteCalls = 0;
const source = {
  question_id: 1,
  version: 1,
  exam_type: 'second',
  grade: 2,
  year: 2026,
  number: 1,
  text: '大問の本文',
  field_id: null,
  question_type: 'fill_in',
  sub_questions: [
    { sub_question_id: 1, number: 1, text: '解答欄{{イ}}を埋める本文' },
  ],
  blanks: [
    {
      label: 'イ',
      correct_answer: '答え',
      choices: ['答え', '別の選択肢'],
      alt_answers: [],
      sub_question_number: 1,
    },
  ],
  images: [],
};
await page.route('**/api/**', async (route) => {
  const path = new URL(route.request().url()).pathname;
  if (!path.startsWith('/api/')) return route.continue();
  const json = (data, status = 200) => route.fulfill({ status, json: data });
  if (path.includes('/deleted-records/')) {
    if (route.request().method() === 'DELETE') {
      deleteCalls++;
      return json({ deleted: true });
    }
    return json({
      title: '2級・2026年度・問題1',
      fingerprint: 'a'.repeat(64),
      related: [
        { label: '2次問題', count: 1 },
        { label: '解答履歴', count: 4 },
      ],
      blockers: [],
    });
  }
  if (path.endsWith('/reviewer-options'))
    return json({
      available: true,
      examinees: [
        { user_id: 2, name: '回答者A', role: 'learner', is_studying: true },
        { user_id: 3, name: '回答者B', role: 'learner', is_studying: true },
      ],
      candidates: [
        { user_id: 1, name: '管理者', role: 'admin' },
        { user_id: 2, name: '回答者A', role: 'learner', is_studying: true },
        { user_id: 3, name: '回答者B', role: 'learner', is_studying: true },
      ],
    });
  if (path.includes('/written-review'))
    return json({
      items: [],
      total: 0,
      page: 1,
      per_page: 10,
      years: [2026, 2025],
    });
  if (path.endsWith('/record-years'))
    return json({ first: { 1: [], 2: [] }, second: { 1: [], 2: [2026] } });
  if (path.endsWith('/records')) return json({ items: [source], total: 1 });
  if (path.endsWith('/classifications'))
    return json({ fields: [], subfields: [] });
  if (path.endsWith('/me/exam-settings'))
    return json({
      target_grade: '2',
      is_studying: true,
      selected_exam_date_ids: [],
      selected_exam_dates: [],
    });
  if (path.endsWith('/exam-dates')) return json({ items: [], total: 0 });
  if (path.includes('/progress'))
    return json({
      question_count: 0,
      answered_count: 0,
      correct_count: 0,
      accuracy: 0,
    });
  if (path.endsWith('/pending-count')) return json({ pending_count: 0 });
  if (path.includes('feedback'))
    return json({ items: [], total: 0, unread_count: 0 });
  if (path.endsWith('/announcements'))
    return json({ items: [], page: 1, has_more: false, unread_count: 0 });
  if (path.includes('/image') || path.endsWith('.svg'))
    return route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"/>',
    });
  return json({ items: [], total: 0 });
});
const mode = (name) =>
  page
    .getByRole('navigation', { name: '検証画面' })
    .getByRole('button', { name, exact: true })
    .click();
try {
  await page.goto(
    `${process.env.APP_URL || 'http://127.0.0.1:5173'}/scripts/tests/notice-followup-fixture.html`,
  );
  await page.getByRole('button', { name: /年度で絞り込み/ }).click();
  const years = page.getByRole('dialog', { name: '年度を選ぶ' });
  assert.equal(
    await years.locator('.classification-parent[aria-expanded="true"]').count(),
    0,
  );
  await years.getByRole('button', { name: '令和', exact: false }).click();
  await years
    .getByRole('button', { name: '令和8年度（2026）', exact: true })
    .click();
  await years.getByRole('button', { name: 'この年度で確定' }).click();
  assert.equal(await years.count(), 0);
  assert.equal(await page.getByLabel('選択年度').textContent(), '2026');
  await page.getByRole('button', { name: /年度で絞り込み/ }).click();
  assert.equal(
    await years.locator('.classification-parent[aria-expanded="true"]').count(),
    0,
  );
  await years.getByRole('button', { name: '年度メニューを閉じる' }).click();
  console.log(
    'PASS year groups closed by default, multi-selection and confirmation',
  );
  await mode('home');
  await page
    .getByRole('button', { name: /分野別に学ぶ/ })
    .first()
    .click();
  await page.getByRole('button', { name: /学ぶ分野を選ぶ/ }).click();
  const fields = page.getByRole('dialog', { name: '学ぶ分野を選ぶ' });
  assert.equal(
    await fields
      .locator('.classification-parent[aria-expanded="true"]')
      .count(),
    0,
  );
  await fields.getByRole('button', { name: '土工', exact: false }).click();
  await fields.getByRole('button', { name: '施工計画', exact: true }).click();
  await page
    .getByRole('button', { name: 'この条件で学習する →', exact: true })
    .click();
  const start = JSON.parse(await page.getByLabel('出題条件').textContent());
  assert.equal(start.field, '土工');
  assert.equal(start.subfieldId, 12);
  console.log('PASS field learning sends selected subfield ID');
  await mode('review');
  const filter = page.getByRole('group', { name: '解答履歴の絞り込み' });
  for (const label of ['フィードバック', '判定', '級', '年度'])
    await filter.getByText(label, { exact: true }).waitFor();
  const positions = await filter.locator('.ui-select').evaluateAll((elements) =>
    elements.map((element) => {
      const r = element.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width };
    }),
  );
  assert.equal(new Set(positions.map((p) => p.y)).size, 1);
  assert.ok(positions.every((p) => p.width < 400));
  await page.screenshot({ path: '/tmp/notice-followup-review-1440.png' });
  console.log('PASS review filter names and compact horizontal layout');
  await mode('pairs');
  await page.getByRole('checkbox', { name: /このお知らせの記述解答/ }).check();
  await page
    .getByRole('button', { name: '回答者Aの採点者：管理者が担当', exact: true })
    .click();
  await page
    .getByRole('dialog', { name: '回答者Aの採点者を選ぶ' })
    .getByRole('button', { name: '回答者B', exact: true })
    .click();
  await page
    .getByRole('button', { name: '相互に設定', exact: true })
    .first()
    .click();
  assert.deepEqual(
    JSON.parse(await page.getByLabel('採点者の設定').textContent()),
    [
      { examinee_user_id: 2, reviewer_user_id: 3 },
      { examinee_user_id: 3, reviewer_user_id: 2 },
    ],
  );
  console.log('PASS pre-send reviewer and mutual-pair selection');
  await mode('delete');
  await page.getByRole('button', { name: '完全削除', exact: true }).click();
  const deletion = page.getByRole('dialog', { name: '対象を完全削除' });
  await deletion.getByText('解答履歴：4件').waitFor();
  assert.equal(
    await deletion
      .getByRole('button', { name: 'この1件を完全削除する' })
      .isEnabled(),
    true,
  );
  await deletion
    .getByRole('button', { name: 'キャンセル', exact: true })
    .click();
  assert.equal(deleteCalls, 0);
  await page.getByRole('button', { name: '完全削除', exact: true }).click();
  assert.equal(await deletion.locator('input').count(), 0);
  await deletion.getByRole('button', { name: 'この1件を完全削除する' }).click();
  await page.getByText('削除済み一覧から取り除きました').waitFor();
  assert.equal(deleteCalls, 1);
  console.log('PASS deletion impact, cancellation and two-button confirmation');
  await mode('picker');
  await page.getByRole('button', { name: '問題を選ぶ', exact: true }).click();
  await page
    .getByRole('searchbox', { name: '問題文・模擬試験名で検索', exact: true })
    .fill('大問');
  await page
    .locator('.mock-window-result')
    .filter({ hasText: '問題1' })
    .first()
    .click();
  await page.getByText('小問1を配信に含める', { exact: true }).waitFor();
  assert.equal(
    await page
      .locator('.mock-picker-window-preview label')
      .filter({ hasText: '{{' })
      .count(),
    0,
  );
  console.log(
    'PASS question picker no duplicate raw question text below preview',
  );
  await page
    .getByRole('button', { name: '選択を確定する', exact: true })
    .click();
  await mode('quiz');
  await page
    .getByRole('textbox', { name: '空欄イの解答' })
    .fill('提出する記述');
  await page
    .getByRole('button', { name: '回答を提出する', exact: true })
    .click();
  await page
    .getByText(/採点待ち/)
    .last()
    .waitFor();
  assert.equal(await page.getByText('× 不正解', { exact: true }).count(), 0);
  console.log(
    'PASS paired short-answer submission stays pending without self-grading',
  );
  await page
    .getByRole('button', { name: /分野別に学ぶ/ })
    .first()
    .click();
  const switchDialog = page.getByRole('dialog', {
    name: '分野別に学ぶ',
    exact: true,
  });
  await switchDialog.getByRole('button', { name: /学ぶ分野を選ぶ/ }).click();
  const subfields = page.getByRole('dialog', {
    name: '分野を選ぶ',
    exact: true,
  });
  assert.equal(
    await subfields
      .locator('.classification-parent[aria-expanded="true"]')
      .count(),
    0,
  );
  await subfields.getByRole('button', { name: '土工', exact: false }).click();
  await subfields
    .getByRole('button', { name: '施工計画', exact: true })
    .click();
  assert.equal(
    await switchDialog.locator('input[name="field"]').inputValue(),
    '土工::12',
  );
  await switchDialog
    .getByRole('button', { name: '閉じる', exact: true })
    .click();
  console.log('PASS in-lesson field switch also preserves subfield selection');
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      true,
      `overflow at ${width}`,
    );
    await page.screenshot({ path: `/tmp/notice-followup-quiz-${width}.png` });
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
