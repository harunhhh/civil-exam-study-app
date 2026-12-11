/* global process, console, URL, getComputedStyle, setTimeout */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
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
    'shared-question-picker browser',
    { skip: 'playwright が入っていない' },
    () => {},
  );
  // 飛ばした結果が node --test に届いてから終わる。
  await new Promise((resolve) => setTimeout(resolve, 0));
  process.exit(0);
}
const browser = await chromium.launch({
  headless: true,
  args: ['--no-sandbox'],
});
const phase = process.env.PHASE || 'after';
const results = [];
try {
  for (const width of [1280, 390])
    for (const mode of ['notice', 'second', 'first']) {
      const page = await browser.newPage({ viewport: { width, height: 1000 } });
      const errors = [];
      let failed = false;
      page.on('pageerror', (e) => {
        errors.push(e.message);
        console.log('PAGEERROR', e.message);
      });
      page.on('console', (m) => {
        if (m.type() === 'error') console.log('CONSOLE', m.text());
      });
      await page.route('**/api/**', async (route) => {
        const path = new URL(route.request().url()).pathname;
        if (!path.startsWith('/api/')) return route.continue();
        const json = (data, status = 200) =>
          route.fulfill({ json: data, status });
        if (path.endsWith('/record-years'))
          return json({
            first: { 1: [2026], 2: [2026] },
            second: { 1: [2026], 2: [2026] },
          });
        if (path.endsWith('/mock-exams'))
          return json({
            items: [true, false].map((published, index) => ({
              mock_exam_id: index + 50,
              title: `検証用模擬試験${index}`,
              grade: '2',
              exam_stage: '2',
              time_limit_minutes: 30,
              is_published: published,
              question_ids: [],
              question_summaries: [],
              sections: [],
            })),
            has_more: false,
          });
        if (path.endsWith('/classifications'))
          return json({ fields: [], subfields: [] });
        if (
          !failed &&
          new URL(route.request().url()).searchParams.get('q') === '通信エラー'
        ) {
          failed = true;
          return json({ detail: '検証用の通信エラー' }, 500);
        }
        if (
          path.endsWith('/records') ||
          path.endsWith('/first-question-sources')
        )
          return json({
            items: Array.from({ length: 21 }, (_, i) => ({
              question_id: i + 1,
              version: 1,
              exam_type: path.includes('first') ? 'first' : 'second',
              grade: 2,
              year: 2026,
              number: i + 1,
              text: `検証問題${i + 1}の本文`,
              field_id: null,
              question_type: 'fill_in',
              sub_questions: [
                {
                  sub_question_id: i + 100,
                  number: 1,
                  text: '解答欄{{イ}}の本文',
                },
              ],
              blanks: [
                {
                  label: 'イ',
                  correct_answer: '答え',
                  choices: ['答え', '別'],
                  alt_answers: [],
                  sub_question_number: 1,
                },
              ],
              images: [],
            })),
            total: 21,
            has_more: false,
          });
        return json({ items: [], total: 0 });
      });
      await page.goto(
        `${process.env.APP_URL || 'http://127.0.0.1:5173'}/scripts/tests/shared-question-picker-fixture.html?mode=${mode}`,
      );
      if (mode === 'notice')
        await page
          .getByRole('button', { name: '問題を選ぶ', exact: true })
          .click({ timeout: 10000 });
      const dialog = page.locator('dialog[open]').first();
      await dialog
        .getByRole('heading', { name: '問題を選ぶ', exact: true })
        .waitFor();
      await dialog.getByRole('searchbox').fill('検証');
      await dialog.locator('.mock-window-result').first().waitFor();
      await dialog.getByRole('button', { name: '次へ', exact: true }).click();
      assert.equal(
        await dialog.locator('.mock-window-result').count(),
        mode === 'notice' ? 20 : 1,
      );
      await dialog.getByRole('button', { name: '前へ', exact: true }).click();
      await dialog.locator('.mock-window-result').first().click();
      await dialog
        .getByRole('button', { name: 'この問題を選ぶ', exact: true })
        .click();
      if (mode === 'notice') {
        assert.equal(
          await dialog.locator('input[type=checkbox]').first().isChecked(),
          true,
        );
      } else
        await dialog
          .getByRole('button', { name: '選択済みの範囲です', exact: true })
          .waitFor();
      const selection = JSON.parse(
        await page.getByLabel('選択結果').textContent(),
      );
      if (mode === 'notice') assert.deepEqual(selection.first, [1]);
      else
        assert.equal(
          selection[0][
            mode === 'first' ? 'first_exam_question_id' : 'question_id'
          ],
          1,
        );
      const heading = await dialog
        .getByRole('heading', { name: '問題を選ぶ', exact: true })
        .evaluate((el) => getComputedStyle(el).fontSize);
      assert.equal(heading, '22.4px');
      assert.ok(
        await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
      );
      await page.screenshot({
        path: `/tmp/shared-picker-${phase}-${mode}-${width}.png`,
      });
      results.push({
        width,
        mode,
        heading,
        selection: await page.getByLabel('選択結果').textContent(),
        text: await dialog.innerText(),
        overflow: await dialog.evaluate((el) => ({
          client: el.clientWidth,
          scroll: el.scrollWidth,
        })),
      });
      if (mode === 'notice') {
        await dialog
          .getByRole('button', { name: /試験区分で絞り込み/ })
          .click();
        await page.getByRole('button', { name: '2次', exact: true }).click();
        await dialog.locator('.mock-window-result').first().waitFor();
        await dialog.locator('.mock-window-result').first().click();
        await dialog
          .getByRole('button', { name: 'この問題を選ぶ', exact: true })
          .click();
        const sub = dialog.getByRole('checkbox', {
          name: '小問1を配信に含める',
        });
        assert.ok(await sub.isChecked());
        await sub.uncheck();
        assert.deepEqual(
          JSON.parse(await page.getByLabel('選択結果').textContent()).selected,
          [],
        );
        await dialog
          .getByRole('button', { name: /絞り込み結果を一括選択/ })
          .click();
        assert.equal(
          JSON.parse(await page.getByLabel('選択結果').textContent()).selected
            .length,
          21,
        );
        await dialog
          .getByRole('button', { name: /選ぶもので絞り込み/ })
          .click();
        await page
          .getByRole('button', { name: '模擬試験', exact: true })
          .click();
        await dialog.locator('.mock-window-result').first().click();
        await dialog
          .getByRole('button', { name: 'この模擬試験を選ぶ', exact: true })
          .click();
        const value = JSON.parse(
          await page.getByLabel('選択結果').textContent(),
        );
        assert.deepEqual(value.mocks, [50]);
        assert.deepEqual(value.selected, []);
        assert.ok(
          await dialog
            .getByRole('checkbox', { name: '模擬試験検証用模擬試験1を選択' })
            .isDisabled(),
        );
      } else {
        await dialog.getByRole('searchbox').fill('通信エラー');
        await dialog.getByRole('alert').waitFor();
        await dialog
          .getByRole('button', { name: '再読み込み', exact: true })
          .click();
        await dialog.locator('.mock-window-result').first().waitFor();
        if (mode === 'second') {
          await dialog.getByRole('button', { name: /問題の種類/ }).click();
          await page
            .getByRole('button', { name: '経験記述フォーマット', exact: true })
            .click();
          await dialog.getByRole('searchbox').fill('検証');
          await dialog
            .getByRole('button', { name: /検証用の経験記述/ })
            .click();
          await dialog
            .getByRole('button', {
              name: 'このフォーマットを選ぶ',
              exact: true,
            })
            .click();
          const items = JSON.parse(
            await page.getByLabel('選択結果').textContent(),
          );
          assert.equal(items.at(-1).experience_format_id, 70);
        }
      }
      await dialog.getByRole('button', { name: '問題選択を閉じる' }).click();
      assert.equal(await page.locator('dialog[open]').count(), 0);
      assert.deepEqual(errors, []);
      await page.close();
    }
  await fs.writeFile(
    `/tmp/shared-picker-${phase}.json`,
    JSON.stringify(results, null, 2),
  );
  console.log(
    `PASS ${phase}: both pickers, first/second, pagination, selection, subquestion, close, 1280/390, no page errors`,
  );
} finally {
  await browser.close();
}
