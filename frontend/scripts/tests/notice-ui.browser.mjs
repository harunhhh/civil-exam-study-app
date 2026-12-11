/* global process, console, URL, document, Node, innerWidth, setTimeout */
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
    'notice-ui browser',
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
let checked = false;
let failCheck = false;
let finished = false;
let releaseCheck;
let checkStarted = Promise.withResolvers();
const notices = () => [
  {
    announcement_id: 1,
    title: '文章のみの連絡',
    content: '確認してください',
    target_audience: 'learners',
    question_ids: [],
    checked,
    published_at: '2026-11-11T00:00:00Z',
    status: 'published',
    version: 1,
    confirmation_counts: { checked_count: 1, target_count: 3 },
  },
  {
    announcement_id: 2,
    title: '問題リンク',
    content: '解いてください',
    question_ids: [1],
    checked: false,
    status: 'published',
  },
  {
    announcement_id: 3,
    title: '模試リンク',
    content: '受験してください',
    question_ids: [],
    mock_exam_ids: [1],
    mock_exams: [{ mock_exam_id: 1, title: '模試' }],
    checked: false,
    status: 'published',
  },
];
const choices = ['1．', '2．', '3．', '4．'];
const choice_images = Object.fromEntries(
  choices.map((choice, i) => [
    choice,
    [{ url: `/api/fixture/choice-${i + 1}.svg`, label: `選択肢${i + 1}` }],
  ]),
);
await page.route('**/api/**', async (route) => {
  const url = new URL(route.request().url());
  const path = url.pathname;
  if (!path.startsWith('/api/')) return route.continue();
  const json = (data, status = 200) => route.fulfill({ status, json: data });
  if (path.includes('/image') || path.endsWith('.svg'))
    return route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="160"><rect width="400" height="160" fill="#e5efdf"/><text x="20" y="70" font-size="24">image fixture</text></svg>',
    });
  if (path.endsWith('/check')) {
    await new Promise((resolve) => {
      releaseCheck = resolve;
      checkStarted.resolve();
    });
    if (failCheck) return json({ detail: '保存失敗' }, 500);
    checked = true;
    return json({ checked: true });
  }
  if (path.endsWith('/announcements'))
    return json({
      items: notices(),
      page: 1,
      has_more: false,
      unread_count: checked ? 2 : 3,
    });
  if (path.endsWith('/learning-progress'))
    return json({
      tracking_status: 'tracked',
      target_count: 1,
      completed_count: 1,
      items: [
        {
          recipient_id: 1,
          name: '架空学習者',
          status: 'completed',
          latest_completed_run_id: 'run1',
          completed_at: '2026-11-11T00:00:00Z',
        },
      ],
      total: 1,
      page: 1,
      per_page: 10,
    });
  if (path.includes('/learning-runs/'))
    return json({
      completed_at: '2026-11-11T00:00:00Z',
      units: [
        {
          question: {
            question_id: 1,
            grade: 1,
            year: 2026,
            number: 1,
            field: '',
            text: '',
            diagram: false,
            exam_type: 'first',
            images: [{ url: '/api/fixture/problem.svg', label: '問題図' }],
            blanks: [{ blank_id: 1, label: '1', choices, choice_images }],
          },
          answers: { 1: '2．' },
          results: [
            {
              blank_id: 1,
              correct_answer: '2．',
              is_correct: true,
              explanation: '解説文章',
              images: [
                { url: '/api/fixture/explanation.svg', label: '解説図' },
              ],
            },
          ],
        },
      ],
    });
  if (path === '/api/mock-exams')
    return json({
      items: [
        {
          mock_exam_id: 1,
          title: '配信模試',
          grade: '1',
          exam_stage: '1',
          delivery_status: 'active',
          sections: [
            {
              key: 'single',
              question_count: 1,
              time_limit_minutes: 30,
              finished,
              attempt_id: 'a1',
            },
          ],
        },
      ],
    });
  if (path.endsWith('/pending-count')) return json({ pending_count: 0 });
  if (path.includes('feedback'))
    return json({ items: [], total: 0, unread_count: 0 });
  if (path === '/api/me/exam-settings')
    return json({
      target_grade: '1',
      is_studying: true,
      selected_exam_date_ids: [1],
      selected_exam_dates: [
        {
          exam_date_id: 1,
          name: '検証試験',
          exam_date: '2026-12-01',
          grade: '1',
          version: 1,
          days_remaining: 20,
        },
      ],
    });
  if (path === '/api/exam-dates') return json({ items: [], total: 0 });
  if (path.includes('/progress'))
    return json({
      question_count: 0,
      answered_count: 0,
      correct_count: 0,
      accuracy: 0,
      grades: [],
    });
  if (path.includes('/study-period')) return json({ items: [], total: 0 });
  if (path.endsWith('/record-years'))
    return json({ first: { 1: [], 2: [] }, second: { 1: [], 2: [] } });
  if (path.endsWith('/classifications'))
    return json({ fields: [], subfields: [] });
  return json({ items: [], total: 0, fields: [], subfields: [] });
});
const base = process.env.APP_URL || 'http://127.0.0.1:5173';
const fixture = `${base}/scripts/tests/notice-ui-fixture.html`;
const mode = async (value) =>
  page
    .getByRole('navigation', { name: '検証画面' })
    .getByRole('button', { name: value, exact: true })
    .click();
try {
  await page.goto(fixture);
  await page
    .getByRole('legend')
    .count()
    .catch(() => {});
  await page.getByText('選択肢から1つ選ぶ').waitFor();
  assert.equal(await page.locator('textarea').count(), 0);
  assert.equal(await page.locator('.quiz-question-text').count(), 0);
  assert.equal(await page.getByRole('radio').count(), 4);
  assert.equal(await page.locator('.quiz-choices img').count(), 4);
  await page.getByRole('radio').nth(1).check();
  assert.equal(await page.getByRole('radio').nth(1).isChecked(), true);
  await page
    .getByRole('button', { name: '正答・解説を表示', exact: true })
    .click();
  assert.equal(
    await page.locator('img[src="/api/fixture/choice-2.svg"]').count(),
    2,
  );
  await page.getByText('解説の図', { exact: true }).count();
  console.log(
    'PASS first-exam preview: no empty textbox, all choices and answer images',
  );
  await mode('second');
  await page.getByText('空欄（イ）の語句を選ぶ').waitFor();
  await page.getByRole('button', { name: '小問2（ロ）', exact: true }).click();
  await page.getByRole('textbox', { name: '空欄ロの解答' }).fill('安全');
  assert.equal(
    await page.getByText('空欄（イ）の文章', { exact: true }).count(),
    0,
  );
  console.log(
    'PASS second-exam preview: subquestion switching and live answer field',
  );
  await mode('answers');
  await page.getByRole('button', { name: '対象者一覧・回答を表示' }).click();
  await page.getByRole('button', { name: '回答を見る', exact: true }).click();
  const answers = page.getByRole('dialog', { name: /さんの回答$/ });
  await answers.getByRole('img', { name: '問題図' }).waitFor();
  assert.equal(await answers.getByRole('radio').count(), 4);
  assert.equal(await answers.getByRole('radio').nth(1).isChecked(), true);
  assert.equal(await answers.locator('dd img').count(), 2);
  await answers.getByRole('img', { name: '解説図' }).waitFor();
  await page.screenshot({ path: '/tmp/notice-answers-1440.png' });
  await answers.getByRole('button', { name: '閉じる', exact: true }).click();
  console.log(
    'PASS submitted first-exam answers: problem, choices, selected/correct answer and explanation images',
  );
  await mode('notices');
  await page.getByRole('button', { name: '確認した', exact: true }).waitFor();
  assert.equal(
    await page.getByRole('button', { name: '確認した', exact: true }).count(),
    1,
  );
  assert.equal(await page.getByRole('checkbox').count(), 0);
  await page.getByRole('button', { name: '確認した', exact: true }).click();
  await page.getByRole('button', { name: '保存中…', exact: true }).waitFor();
  await checkStarted.promise;
  releaseCheck();
  await page.getByRole('button', { name: '確認済み', exact: true }).waitFor();
  await page.getByRole('button', { name: /お知らせに未読が2件/ }).waitFor();
  console.log(
    'PASS text-only acknowledgement and immediate header unread refresh',
  );
  await page.getByRole('button', { name: /お知らせに未読が2件/ }).click();
  await page.getByRole('dialog', { name: 'お知らせ', exact: true }).waitFor();
  await page
    .getByRole('dialog', { name: 'お知らせ', exact: true })
    .getByRole('button', { name: '閉じる', exact: true })
    .click();
  console.log('PASS header opens announcement dialog directly');
  await mode('panel');
  await page.getByText('配信 1件', { exact: true }).waitFor();
  finished = true;
  await mode('preview');
  await mode('panel');
  await page
    .getByRole('button', { name: /配信された問題と採点のお知らせ/ })
    .waitFor();
  assert.equal(await page.getByText('配信 1件', { exact: true }).count(), 0);
  console.log('PASS completed delivery badge clears');
  await mode('admin');
  await page.getByText(/確認済み 1人 ／ 3人/).waitFor();
  await page
    .getByRole('button', { name: '届ける相手：学習中', exact: true })
    .waitFor();
  assert.equal(await page.getByText('学習者のみ', { exact: true }).count(), 0);
  console.log(
    'PASS admin-only acknowledgement counts and studying audience label',
  );
  await mode('home');
  await page.getByText('検証試験', { exact: true }).waitFor();
  const order = await page.evaluate(() => {
    const countdown = document.querySelector('.selected-exams');
    const panel = document.querySelector('.home-mock-exams');
    const learning = document.querySelector('.home-learning');
    return {
      html: panel?.previousElementSibling?.outerHTML.slice(0, 120),
      beforeLearning: !!(
        panel.compareDocumentPosition(learning) &
        Node.DOCUMENT_POSITION_FOLLOWING
      ),
      afterCountdown:
        !!countdown &&
        !!(
          countdown.compareDocumentPosition(panel) &
          Node.DOCUMENT_POSITION_FOLLOWING
        ),
    };
  });
  assert.equal(order.beforeLearning, true);
  assert.equal(order.afterCountdown, true, JSON.stringify(order));
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      true,
      `overflow at ${width}`,
    );
    await page.screenshot({ path: `/tmp/notice-home-${width}.png` });
  }
  console.log('PASS delivery panel under countdown at 1440/768/390px');
  // Explicit rollback case with a delayed failure.
  checked = false;
  failCheck = true;
  checkStarted = Promise.withResolvers();
  await page.goto(fixture);
  await mode('notices');
  await page.getByRole('button', { name: '確認した', exact: true }).click();
  await page.getByRole('button', { name: '保存中…', exact: true }).waitFor();
  await checkStarted.promise;
  releaseCheck();
  await page
    .getByText('確認を保存できませんでした。もう一度お試しください。')
    .waitFor();
  await page.getByRole('button', { name: '確認した', exact: true }).waitFor();
  console.log('PASS failed acknowledgement restores actionable button');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
