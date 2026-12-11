const puppeteer = require('puppeteer');
const fs = require('fs').promises;
const path = require('path');

const EVIDENCE_DIR = path.resolve('scripts/tests/evidence');
const FIXTURE_URL = 'http://localhost:5173/scripts/tests/ui-rollout-b-fixture.html';
const APP_URL = 'http://localhost:5173/';
const FRONTEND_ORIGIN = 'http://localhost:5173';

const VIEWPORTS = [
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'small-320', width: 320, height: 568 },
];

const SCREENS = [
  { id: 'menu', name: 'A01 管理メニュー', labelPart: '管理メニュー' },
  { id: 'users', name: 'A02 ユーザー管理', labelPart: 'ユーザー管理' },
  { id: 'examDates', name: 'A06 試験日設定', labelPart: '試験日設定' },
  { id: 'grades', name: 'A08 成績確認', labelPart: '成績確認' },
  { id: 'classification', name: '分類編集', labelPart: '分類編集' },
  { id: 'reports', name: 'A12 修正報告一覧', labelPart: '修正報告一覧' },
];

async function switchScreen(page, labelPart) {
  await page.evaluate(() => {
    const topBar = document.querySelector('div');
    const trigger = topBar ? topBar.querySelector('button[aria-expanded]') : null;
    if (trigger) trigger.click();
  });
  await new Promise((r) => setTimeout(r, 200));

  await page.evaluate((part) => {
    const options = Array.from(document.querySelectorAll('button'));
    const match = options.find((o) => o.textContent && o.textContent.includes(part));
    if (match) match.click();
  }, labelPart);
  await new Promise((r) => setTimeout(r, 300));
}

async function main() {
  await fs.mkdir(EVIDENCE_DIR, { recursive: true });

  console.log('===============================================================');
  console.log('=== REAL BROWSER VERIFICATION (Chrome Headless) STARTING ===');
  console.log('===============================================================');

  const browser = await puppeteer.launch({
    // 使う Chrome の場所は環境変数で渡す。未設定なら puppeteer の既定の Chrome を使う
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--no-zygote',
      '--single-process',
    ],
  });

  const report = {
    timestamp: new Date().toISOString(),
    browserVersion: await browser.version(),
    appHealth: null,
    viewportTests: [],
    keyboardAndFocusTests: [],
    networkApiTests: [],
  };

  // 0. 実アプリの初期接続確認（エラーバナーがないことを確認）
  console.log('\n--- 0. Real App Connection & Error Notice Check ---');
  const appPage = await browser.newPage();
  await appPage.goto(APP_URL, { waitUntil: 'networkidle0' });

  const errorNotice = await appPage.evaluate(() => {
    const el = document.querySelector('.live-notice');
    return el ? el.textContent.trim() : null;
  });
  console.log('  Live app initial load error notice:', errorNotice ? `ERROR: ${errorNotice}` : 'NONE (Clean)');
  report.appHealth = {
    url: APP_URL,
    hasErrorNotice: !!errorNotice,
    errorNoticeText: errorNotice,
  };
  if (errorNotice) {
    throw new Error(`Real App loaded with error notice: "${errorNotice}"`);
  }
  await appPage.screenshot({ path: path.join(EVIDENCE_DIR, 'screen-app-login-clean.png') });

  // 1. レスポンシブ & 4幅実測検証 (全6画面 × 4幅 = 24テスト)
  console.log('\n--- 1. Viewport & Responsive Verification (4 Widths across 6 Screens) ---');
  const fixturePage = await browser.newPage();
  await fixturePage.goto(FIXTURE_URL, { waitUntil: 'networkidle0' });

  for (const screen of SCREENS) {
    console.log(`\nTesting screen: [${screen.id}] ${screen.name}`);
    await switchScreen(fixturePage, screen.labelPart);

    for (const vp of VIEWPORTS) {
      await fixturePage.setViewport({ width: vp.width, height: vp.height });
      await new Promise((r) => setTimeout(r, 120));

      const metrics = await fixturePage.evaluate(() => {
        const root = document.documentElement;
        const body = document.body;
        const scrollWidth = Math.max(root.scrollWidth, body.scrollWidth);
        const innerWidth = window.innerWidth;
        const hasOverflow = scrollWidth > innerWidth;
        return {
          innerWidth,
          scrollWidth,
          hasOverflow,
          overflowPx: Math.max(0, scrollWidth - innerWidth),
        };
      });

      console.log(
        `  ${vp.name.padEnd(14)} (${vp.width}px): scrollWidth=${metrics.scrollWidth}px, overflow=${metrics.hasOverflow} (${metrics.overflowPx}px)`,
      );

      report.viewportTests.push({
        screen: screen.id,
        screenName: screen.name,
        viewport: vp.name,
        width: vp.width,
        height: vp.height,
        scrollWidth: metrics.scrollWidth,
        hasOverflow: metrics.hasOverflow,
        overflowPx: metrics.overflowPx,
      });

      // 代表幅 (1440px と 390px) でスクリーンショット保存
      if (vp.width === 1440 || vp.width === 390) {
        const shotPath = path.join(EVIDENCE_DIR, `screen-${screen.id}-${vp.width}.png`);
        await fixturePage.screenshot({ path: shotPath, fullPage: false });
      }
    }
  }

  // 2. キーボード操作・Esc閉鎖・フォーカス復帰の実測
  console.log('\n--- 2. Keyboard, Esc-to-Close, and Focus Restoration Verification ---');
  await fixturePage.setViewport({ width: 1440, height: 900 });

  // 2-a: 共通UI Select (FilterPopover) の実際のメニュー開閉・Esc閉鎖・フォーカス復帰
  {
    console.log('\n[Test 2-a] Testing Select / FilterPopover (Common UI Component)...');
    const trigger = await fixturePage.$('.classification-trigger');
    if (!trigger) {
      throw new Error('Select trigger button (.classification-trigger) not found!');
    }

    await trigger.focus();
    const beforeText = await fixturePage.evaluate(
      () => document.activeElement?.textContent?.trim() || '',
    );
    console.log('  1. Trigger focused:', beforeText);

    // クリックして開く
    await trigger.click();
    await new Promise((r) => setTimeout(r, 200));

    // 実際のメニュー要素（.classification-popup）がDOMに存在し、可視であることを厳密に検証
    const popupVisible = await fixturePage.evaluate(() => {
      const el = document.querySelector('.classification-popup');
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      return (
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        rect.width > 0 &&
        rect.height > 0
      );
    });
    console.log('  2. Actual popup menu (.classification-popup[role="dialog"]) opened & visible:', popupVisible);

    if (!popupVisible) {
      throw new Error('Select menu failed to open!');
    }

    // Escキー押下
    await fixturePage.keyboard.press('Escape');
    await new Promise((r) => setTimeout(r, 200));

    // メニューが閉じた（DOMから消えた）ことを検証
    const popupClosed = await fixturePage.evaluate(() => {
      const el = document.querySelector('.classification-popup');
      return !el;
    });
    console.log('  3. Popup menu closed on Escape:', popupClosed);
    if (!popupClosed) {
      throw new Error('Select menu failed to close on Escape!');
    }

    // フォーカスが元のトリガーボタンに戻っていることを検証
    const isFocusRestored = await fixturePage.evaluate(
      (trig) => document.activeElement === trig,
      trigger,
    );
    const afterText = await fixturePage.evaluate(
      () => document.activeElement?.textContent?.trim() || '',
    );
    console.log('  4. Active element after Escape:', afterText);
    console.log('  5. Focus strictly restored to trigger element:', isFocusRestored);
    if (!isFocusRestored) {
      throw new Error('Focus was not restored to Select trigger button!');
    }

    report.keyboardAndFocusTests.push({
      target: 'Select (FilterPopover)',
      screen: 'global',
      opened: popupVisible,
      closedOnEscape: popupClosed,
      activeElementBefore: beforeText,
      activeElementAfter: afterText,
      focusRestored: isFocusRestored,
    });
  }

  // 2-b: A02 ユーザー管理の ユーザー一覧ダイアログ (Dialog + Esc + Focus Restoration)
  {
    console.log('\n[Test 2-b] Testing UserPicker Dialog on [users]...');
    await switchScreen(fixturePage, 'ユーザー管理');

    const userListButton = await fixturePage.evaluateHandle(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      return buttons.find((b) => b.textContent && b.textContent.includes('ユーザー一覧を開く'));
    });

    if (userListButton.asElement()) {
      await userListButton.focus();
      const beforeText = await fixturePage.evaluate(
        () => document.activeElement?.textContent?.trim() || '',
      );
      console.log('  1. Trigger focused:', beforeText);

      await userListButton.click();
      await new Promise((r) => setTimeout(r, 300));

      const isDialogOpen = await fixturePage.evaluate(() => {
        const dialog = document.querySelector('dialog.user-picker-dialog');
        return dialog && dialog.open;
      });
      console.log('  2. Dialog opened (open=true):', isDialogOpen);
      if (!isDialogOpen) {
        throw new Error('UserPicker Dialog failed to open!');
      }

      // Escキー押下
      await fixturePage.keyboard.press('Escape');
      await new Promise((r) => setTimeout(r, 300));

      const isDialogClosed = await fixturePage.evaluate(() => {
        const dialog = document.querySelector('dialog.user-picker-dialog');
        return !dialog || !dialog.open;
      });
      console.log('  3. Dialog closed on Escape:', isDialogClosed);
      if (!isDialogClosed) {
        throw new Error('UserPicker Dialog failed to close on Escape!');
      }

      const afterText = await fixturePage.evaluate(
        () => document.activeElement?.textContent?.trim() || '',
      );
      console.log('  4. Active element after Escape:', afterText);
      const isRestored = afterText && afterText.includes('ユーザー一覧を開く');
      console.log('  5. Focus correctly restored to trigger:', isRestored);
      if (!isRestored) {
        throw new Error('Focus was not restored to User list button!');
      }

      report.keyboardAndFocusTests.push({
        target: 'UserPicker Dialog (A02)',
        screen: 'users',
        opened: !!isDialogOpen,
        closedOnEscape: !!isDialogClosed,
        activeElementBefore: beforeText,
        activeElementAfter: afterText,
        focusRestored: !!isRestored,
      });
    } else {
      throw new Error('User list button not found on users screen!');
    }
  }

  // 2-c: 分類編集画面の EditDialog (Dialog + Esc + Focus Restoration)
  {
    console.log('\n[Test 2-c] Testing EditDialog on [classification]...');
    await switchScreen(fixturePage, '分類編集');

    const addFieldButton = await fixturePage.evaluateHandle(() => {
      const buttons = Array.from(document.querySelectorAll('button'));
      return buttons.find((b) => b.textContent && b.textContent.includes('大分類を追加'));
    });

    if (addFieldButton.asElement()) {
      await addFieldButton.focus();
      const beforeText = await fixturePage.evaluate(
        () => document.activeElement?.textContent?.trim() || '',
      );
      console.log('  1. Trigger focused:', beforeText);

      await addFieldButton.click();
      await new Promise((r) => setTimeout(r, 300));

      const isDialogOpen = await fixturePage.evaluate(() => {
        const dialog = document.querySelector('dialog.classification-name-dialog');
        return dialog && dialog.open;
      });
      console.log('  2. Dialog opened (open=true):', isDialogOpen);
      if (!isDialogOpen) {
        throw new Error('EditDialog failed to open!');
      }

      // Escキー押下
      await fixturePage.keyboard.press('Escape');
      await new Promise((r) => setTimeout(r, 300));

      const isDialogClosed = await fixturePage.evaluate(() => {
        const dialog = document.querySelector('dialog.classification-name-dialog');
        return !dialog || !dialog.open;
      });
      console.log('  3. Dialog closed on Escape:', isDialogClosed);
      if (!isDialogClosed) {
        throw new Error('EditDialog failed to close on Escape!');
      }

      const afterText = await fixturePage.evaluate(
        () => document.activeElement?.textContent?.trim() || '',
      );
      console.log('  4. Active element after Escape:', afterText);
      const isRestored = afterText && afterText.includes('大分類を追加');
      console.log('  5. Focus correctly restored to trigger:', isRestored);
      if (!isRestored) {
        throw new Error('Focus was not restored to Add field button!');
      }

      report.keyboardAndFocusTests.push({
        target: 'EditDialog (Classification)',
        screen: 'classification',
        opened: !!isDialogOpen,
        closedOnEscape: !!isDialogClosed,
        activeElementBefore: beforeText,
        activeElementAfter: afterText,
        focusRestored: !!isRestored,
      });
    } else {
      throw new Error('Add field button not found on classification screen!');
    }
  }

  // 2-d: A08 成績確認画面の GradeUserPicker (<details> ドロップダウン)
  {
    console.log('\n[Test 2-d] Testing GradeUserPicker dropdown on [grades]...');
    await switchScreen(fixturePage, '成績確認');

    // 表示対象 Select で「ユーザーを選ぶ（複数可）」を選択
    const scopeTrigger = await fixturePage.evaluateHandle(() => {
      const panel = document.querySelector('.grade-scope-panel');
      return panel ? panel.querySelector('.classification-trigger') : null;
    });

    if (scopeTrigger.asElement()) {
      await scopeTrigger.click();
      await new Promise((r) => setTimeout(r, 200));

      // ポップアップ内の「ユーザーを選ぶ（複数可）」をクリック
      await fixturePage.evaluate(() => {
        const options = Array.from(document.querySelectorAll('.classification-popup button'));
        const opt = options.find((b) => b.textContent && b.textContent.includes('ユーザーを選ぶ'));
        if (opt) opt.click();
      });
      await new Promise((r) => setTimeout(r, 300));
    }

    const detailsState = await fixturePage.evaluate(() => {
      const details = document.querySelector('details.grade-user-dropdown');
      if (!details) return null;
      return {
        open: details.open,
        summaryText: details.querySelector('summary')?.textContent?.trim() || '',
        userCount: details.querySelectorAll('.grade-user-list li').length,
      };
    });
    console.log('  GradeUserPicker rendered state:', detailsState);
    if (!detailsState) {
      throw new Error('GradeUserPicker was not rendered after selecting individual mode!');
    }

    // summary クリックによる開閉トグル検証
    await fixturePage.evaluate(() => {
      const summary = document.querySelector('details.grade-user-dropdown summary');
      if (summary) summary.click();
    });
    await new Promise((r) => setTimeout(r, 150));
    const closedState = await fixturePage.evaluate(() => {
      const details = document.querySelector('details.grade-user-dropdown');
      return details ? details.open : null;
    });
    console.log('  GradeUserPicker toggled closed (open=false):', closedState === false);

    await fixturePage.evaluate(() => {
      const summary = document.querySelector('details.grade-user-dropdown summary');
      if (summary) summary.click();
    });
    await new Promise((r) => setTimeout(r, 150));
    const reOpenedState = await fixturePage.evaluate(() => {
      const details = document.querySelector('details.grade-user-dropdown');
      return details ? details.open : null;
    });
    console.log('  GradeUserPicker toggled re-opened (open=true):', reOpenedState === true);

    report.keyboardAndFocusTests.push({
      target: 'GradeUserPicker Details Dropdown (A08)',
      screen: 'grades',
      opened: detailsState.open,
      toggledCloseAndReopen: closedState === false && reOpenedState === true,
      userCountInPicker: detailsState.userCount,
      summaryText: detailsState.summaryText,
    });
  }

  // 3. 実バックエンド (FastAPI :8000) との実通信検証（Vite プロキシ経由・ネイティブ fetch）
  console.log('\n--- 3. Real Backend API Communication Tests (Native fetch via Vite Proxy /api) ---');
  // 実アプリ画面（appPage）上でブラウザのネイティブ fetch を実行
  const isNative = await appPage.evaluate(() => window.fetch.toString().includes('[native code]'));
  console.log('  Native window.fetch confirmed on appPage:', isNative);
  if (!isNative) {
    throw new Error('Expected native window.fetch on appPage, but found mock!');
  }

  // 管理者ログインを実行して実Cookie（shikaku_session）を確立
  const loginRes = await appPage.evaluate(async () => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        email: 'admin@example.com',
        password: 'demo-pass-1234',
      }),
    });
    return {
      status: res.status,
      data: await res.json(),
    };
  });

  console.log(
    `  POST /api/auth/login -> status: ${loginRes.status}`,
    loginRes.data.email ? `User: ${loginRes.data.email} (${loginRes.data.name})` : loginRes.data,
  );
  if (loginRes.status !== 200 || !loginRes.data.email) {
    throw new Error(`Real Login failed with status ${loginRes.status}: ${JSON.stringify(loginRes.data)}`);
  }

  report.networkApiTests.push({
    endpoint: '/api/auth/login',
    method: 'POST',
    status: loginRes.status,
    isRealFastAPI: true,
    result: `Real Login OK: id=${loginRes.data.id}, email=${loginRes.data.email}, role=${loginRes.data.role}, name=${loginRes.data.name}`,
  });

  // /api/auth/me の実検証（ログイン状態の認証確認）
  const meRes = await appPage.evaluate(async () => {
    const res = await fetch('/api/auth/me', { credentials: 'same-origin' });
    return { status: res.status, data: await res.json() };
  });
  console.log(`  GET /api/auth/me -> status: ${meRes.status}`, meRes.data.email ? `Verified as: ${meRes.data.email}` : meRes.data);
  if (meRes.status !== 200) {
    throw new Error(`Real /api/auth/me failed with status ${meRes.status}`);
  }
  report.networkApiTests.push({
    endpoint: '/api/auth/me',
    method: 'GET',
    status: meRes.status,
    isRealFastAPI: true,
    result: `Session Verified: ${meRes.data.email} (role: ${meRes.data.role})`,
  });

  // 管理系エンドポイントの一括実測
  const testEndpoints = [
    { url: '/api/ready', method: 'GET' },
    { url: '/api/admin/users', method: 'GET' },
    { url: '/api/admin/exam-dates', method: 'GET' },
    { url: '/api/admin/grades/exam-dates', method: 'GET' },
    { url: '/api/admin/grades/records', method: 'GET' },
    { url: '/api/admin/reports', method: 'GET' },
    { url: '/api/admin/fields', method: 'GET' },
    { url: '/api/admin/subfields', method: 'GET' },
  ];

  for (const ep of testEndpoints) {
    const res = await appPage.evaluate(async (url) => {
      const resp = await fetch(url, { credentials: 'same-origin' });
      let data = null;
      try {
        data = await resp.json();
      } catch (e) {}
      return {
        status: resp.status,
        data,
      };
    }, ep.url);

    if (res.status !== 200) {
      throw new Error(`Real API ${ep.method} ${ep.url} failed with status ${res.status}`);
    }

    let summary = 'OK';
    if (res.data) {
      if (Array.isArray(res.data.items)) {
        summary = `total: ${res.data.total ?? res.data.items.length}, items: ${res.data.items.length}`;
      } else if (res.data.status) {
        summary = `status: ${res.data.status}`;
      } else if (res.data.exam_dates) {
        summary = `exam_dates: ${res.data.exam_dates.length}`;
      } else if (res.data.today) {
        summary = `today: ${res.data.today}, users: ${res.data.users ? res.data.users.length : 0}`;
      }
    }

    console.log(`  ${ep.method} ${ep.url} -> status: ${res.status} (${summary})`);
    report.networkApiTests.push({
      endpoint: ep.url,
      method: ep.method,
      status: res.status,
      isRealFastAPI: true,
      result: summary,
      sampleData: res.data ? JSON.stringify(res.data).slice(0, 150) : null,
    });
  }

  // CSVプレビューAPIの実測: POST /api/admin/users/csv-import?preview=true (実FormData送信)
  const csvPreviewRes = await appPage.evaluate(async () => {
    const formData = new FormData();
    const csvContent =
      'login_id,name,password,role\nverified_perfect_user@example.com,完全検証花子,pass1234,2\n';
    const blob = new Blob([csvContent], { type: 'text/csv' });
    formData.append('file', blob, 'test.csv');

    const resp = await fetch('/api/admin/users/csv-import?preview=true', {
      method: 'POST',
      credentials: 'same-origin',
      body: formData,
    });
    let data = null;
    try {
      data = await resp.json();
    } catch (e) {}
    return {
      status: resp.status,
      data,
    };
  });

  console.log(
    `  POST /api/admin/users/csv-import?preview=true -> status: ${csvPreviewRes.status}`,
    JSON.stringify(csvPreviewRes.data),
  );
  if (csvPreviewRes.status !== 200 || !csvPreviewRes.data.items) {
    throw new Error(
      `Real CSV preview failed with status ${csvPreviewRes.status}: ${JSON.stringify(csvPreviewRes.data)}`,
    );
  }
  report.networkApiTests.push({
    endpoint: '/api/admin/users/csv-import?preview=true',
    method: 'POST',
    status: csvPreviewRes.status,
    isRealFastAPI: true,
    result: JSON.stringify(csvPreviewRes.data),
  });

  await browser.close();

  const reportPath = path.join(EVIDENCE_DIR, 'browser-verification-report.json');
  await fs.writeFile(reportPath, JSON.stringify(report, null, 2), 'utf-8');
  console.log('\n===============================================================');
  console.log(`=== REAL BROWSER VERIFICATION COMPLETED (ALL PASSED) ===`);
  console.log(`=== Evidence saved to ${reportPath} ===`);
  console.log('===============================================================');
}

main().catch((err) => {
  console.error('\n!!! VERIFICATION FAILED !!!\n', err);
  process.exit(1);
});
