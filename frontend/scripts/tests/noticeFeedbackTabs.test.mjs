import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { production } from '../ast-test-helpers.mjs';

const Button = (props) => {
  const attributes = { ...props };
  delete attributes.variant;
  return React.createElement('button', attributes);
};
function nodes(tree) {
  return React.isValidElement(tree)
    ? [tree, ...React.Children.toArray(tree.props.children).flatMap(nodes)]
    : [];
}

function notice({
  open = true,
  tab = 'admin',
  busy = false,
  latest = null,
  error = false,
} = {}) {
  const values = [latest, 3, false, error, 0, open, false, '', tab, busy, 2];
  const changes = [],
    refs = [];
  let index = 0;
  const source = production('components/HomeNoticeBox.tsx');
  const Component = source.fn('HomeNoticeBox', {
    NOTICE_TABS: source.variable('NOTICE_TABS', {}),
    React,
    Suspense: React.Suspense,
    Button,
    DialogHeader: () => null,
    useId: () => 'test-notice',
    useState() {
      const key = index++;
      return [values[key], (value) => changes.push([key, value])];
    },
    useRef(value) {
      const ref = { current: value };
      refs.push(ref);
      return ref;
    },
    useEffect() {},
    useAnnouncementRefresh() {},
    usePageRoute: () => ({ location: '/home', go() {} }),
    MascotNotice: () => React.createElement('p', null, '管理者のお知らせ本文'),
    MockFeedbackPage: (props) =>
      React.createElement(
        'p',
        null,
        props.embedded ? '本人の採点結果' : '別画面',
      ),
    OpenReportList: () => React.createElement('p', null, '問題修正の報告'),
  });
  const tree = Component({ canCheck: true, onPractice() {} });
  return { tree, changes, refs };
}

test('管理者向け配信が0件でも本人の採点結果へ進む入口がある', () => {
  for (const error of [false, true]) {
    const html = renderToStaticMarkup(notice({ open: false, error }).tree);
    assert.match(html, /お知らせ・採点結果を見る/);
    assert.doesNotMatch(html, /本人の採点結果/);
    if (error) assert.match(html, /お知らせを読み込めませんでした/);
  }
});

test('タブは配信・本人結果・問題修正の報告を区別し、非選択パネルを隠して未確認件数を表示する', () => {
  for (const tab of ['admin', 'feedback', 'reports']) {
    const { tree } = notice({ tab });
    const tabs = nodes(tree).filter((node) => node.props.role === 'tab');
    assert.equal(tabs.length, 3);
    assert.equal(tabs[0].props['aria-selected'], tab === 'admin');
    assert.equal(tabs[1].props['aria-selected'], tab === 'feedback');
    assert.equal(tabs[2].props['aria-selected'], tab === 'reports');
    const panels = nodes(tree).filter((node) => node.props.role === 'tabpanel');
    assert.deepEqual(
      panels.map((p) => p.props.hidden),
      [tab !== 'admin', tab !== 'feedback', tab !== 'reports'],
    );
    assert.equal(panels[2].props['aria-labelledby'], tabs[2].props.id);
    assert.equal(panels[1].props['aria-labelledby'], tabs[1].props.id);
    const html = renderToStaticMarkup(tree);
    assert.match(html, /管理者からのお知らせ/);
    assert.match(html, /採点・フィードバック/);
    assert.match(html, /未確認2件/);
    assert.match(html, /問題修正の報告/);
  }
});

test('左右キーでタブの選択とフォーカスを移動し、確認保存中は切替・閉じるを止める', () => {
  const { tree, changes, refs } = notice();
  const focused = [];
  const buttons = refs.find((ref) => Array.isArray(ref.current));
  buttons.current = [0, 1, 2].map((index) => ({
    focus: () => focused.push(index),
  }));
  const tabs = nodes(tree).filter((node) => node.props.role === 'tab');
  let prevented = false;
  tabs[0].props.onKeyDown({
    key: 'ArrowRight',
    preventDefault() {
      prevented = true;
    },
  });
  assert.equal(prevented, true);
  assert.deepEqual(changes.at(-1), [8, 'feedback']);
  assert.deepEqual(focused, [1]);
  // 先頭で左キーを押すと、最後の「問題修正の報告」へ回る
  tabs[0].props.onKeyDown({ key: 'ArrowLeft', preventDefault() {} });
  assert.deepEqual(changes.at(-1), [8, 'reports']);
  assert.deepEqual(focused, [1, 2]);
  const locked = nodes(notice({ busy: true }).tree);
  assert.ok(
    locked.filter((n) => n.props.role === 'tab').every((n) => n.props.disabled),
  );
  assert.equal(
    locked.find((n) => n.props.titleId === 'test-notice-dialog-title').props
      .closeDisabled,
    true,
  );
  let cancelled = false;
  locked
    .find((n) => n.type === 'dialog')
    .props.onCancel({
      preventDefault() {
        cancelled = true;
      },
    });
  assert.equal(cancelled, true);
});

function feedback(props, error = '') {
  const state = [
    [],
    null,
    [],
    0,
    false,
    0,
    0,
    1,
    false,
    0,
    false,
    false,
    error,
    '',
  ];
  const Component = production('pages/learner/MockFeedbackPage.tsx').fn(
    'MockFeedbackPage',
    {
      React,
      Button,
      useState: () => [state.shift(), () => {}],
      useRef: (current) => ({ current }),
      useEffect() {},
      LearnerHeader: () => React.createElement('header', null, 'ヘッダー'),
      PeerAnswer: () => null,
    },
  );
  return renderToStaticMarkup(Component(props));
}

test('既存の専用画面を維持して埋め込みではヘッダーを重複せず、取得失敗を0件扱いしない', () => {
  const embedded = feedback(
    { embedded: true, onBusyChange() {}, onUnreadChange() {} },
    '通信失敗',
  );
  assert.doesNotMatch(embedded, /<main|ヘッダー|ホームへ戻る/);
  assert.match(embedded, /通信失敗/);
  assert.doesNotMatch(embedded, /採点結果はまだ届いていません/);
  const normal = feedback({ onHome() {}, onMyPage() {}, onExit() {} });
  assert.match(normal, /<main/);
  assert.match(normal, /ヘッダー/);
  assert.match(normal, /ホームへ戻る/);
});

test('確認済み保存は一度だけ送信し、失敗時は未確認の内容を保持してロック解除する', async () => {
  let reject;
  const pending = new Promise((_resolve, no) => {
    reject = no;
  });
  let sent = 0;
  const busy = [],
    notices = [];
  const detail = [
    { feedback_id: 4, reviewed_at: '2026-11-06T00:00:00Z', unread: true },
  ];
  const context = {
    working: { current: false },
    selected: { delivery_id: 'owned' },
    detail,
    setBusy: (value) => busy.push(value),
    onBusyChange: (value) => notices.push(value),
    setError: (value) => {
      context.error = value;
    },
    setNotice() {},
    setDetail() {
      assert.fail('失敗時に確認済みへ変更してはいけない');
    },
    setSelected() {
      assert.fail('失敗時に確認済みへ変更してはいけない');
    },
    confirmFeedbackDelivery(id, items) {
      sent++;
      assert.equal(id, 'owned');
      assert.equal(items, detail);
      return pending;
    },
  };
  const confirm = production('pages/learner/MockFeedbackPage.tsx').fn(
    'confirm',
    context,
  );
  const first = confirm();
  await confirm();
  assert.equal(sent, 1);
  assert.deepEqual(notices, [true]);
  reject(new Error('通信失敗'));
  await first;
  assert.equal(context.error, '通信失敗');
  assert.deepEqual(busy, [true, false]);
  assert.deepEqual(notices, [true, false]);
  assert.equal(detail[0].unread, true);
});
