import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { production } from '../ast-test-helpers.mjs';
import {
  linkedQuestionCount,
  linkedQuestionLabel,
} from '../../src/components/announcementLinks.ts';

function elements(tree) {
  if (!React.isValidElement(tree)) return [];
  return [
    tree,
    ...React.Children.toArray(tree.props.children).flatMap(elements),
  ];
}

test('1次だけのお知らせも問題リンクを表示し、クリックで配信IDを渡す', () => {
  const item = {
    announcement_id: 7,
    title: '一次',
    content: '確認',
    question_ids: [],
    first_exam_question_ids: [1, 2],
  };
  const clicks = [];
  function render(row) {
    const states = [[row], 1, false, 0, '', null, undefined, {}];
    const Component = production('components/MascotNotice.tsx').fn(
      'MascotNotice',
      {
        React,
        useState: () => [states.shift(), () => {}],
        useRef: (value) => ({ current: value }),
        useEffect() {},
        useAnnouncementRefresh() {},
        linkedQuestionCount,
        linkedQuestionLabel,
        LocalImage: 'img',
      },
    );
    return elements(
      Component({ canCheck: false, onPractice: (id) => clicks.push(id) }),
    );
  }
  const buttons = render(item).filter(
    (node) => node.props.className === 'notice-button-primary',
  );
  assert.equal(buttons.length, 1);
  assert.deepEqual(buttons[0].props.children, ['リンクの', '2大問', 'を解く']);
  buttons[0].props.onClick();
  assert.deepEqual(clicks, [7]);
  for (const unavailable of [
    { ...item, practice_available: false },
    { ...item, first_exam_question_ids: [] },
  ]) {
    assert.equal(
      render(unavailable).some(
        (node) => node.props.className === 'notice-button-primary',
      ),
      false,
    );
  }
  // 解けないときは理由を出す。リンクがないお知らせには何も出さない
  const reason = (row) =>
    render(row).find(
      (node) => node.props.className === 'notice-practice-unavailable',
    );
  const shown = reason({
    ...item,
    practice_available: false,
    practice_unavailable_reason: '1級と2級の問題が混ざっています',
  });
  assert.match(
    [shown.props.children].flat().join(''),
    /このリンクは解けません（1級と2級の問題が混ざっています）。/,
  );
  assert.equal(
    reason({ ...item, first_exam_question_ids: [], practice_available: false }),
    undefined,
  );
});

test('問題数は1次・2次のIDを別々に数え、古い2次応答も維持する', () => {
  assert.equal(linkedQuestionCount({ question_ids: [1] }), 1);
  assert.equal(
    linkedQuestionCount({ question_ids: [1], first_exam_question_ids: [1] }),
    2,
  );
  assert.equal(
    linkedQuestionCount({ question_ids: [], first_exam_question_ids: [] }),
    0,
  );
});
