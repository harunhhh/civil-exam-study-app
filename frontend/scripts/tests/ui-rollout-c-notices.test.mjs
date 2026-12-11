import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { production } from '../ast-test-helpers.mjs';
import { controls } from '../ui-rollout-c-test-controls.mjs';

test('日本時間の日時欄は日付・時・分を独立変更し、解除時は空文字を返す', () => {
  const changes = [];
  const Component = production('components/NoticeDateTimeField.tsx').fn(
    'NoticeDateTimeField',
    { React, ...controls },
  );
  const tree = Component({
    id: 'starts',
    value: '2026-11-05T09:30',
    onChange: (value) => changes.push(value),
  });
  const [dateLabel, hourLabel, minuteLabel, clear] = React.Children.toArray(
    tree.props.children,
  );
  const date = React.Children.toArray(dateLabel.props.children).find((child) =>
    React.isValidElement(child),
  );
  const hour = React.Children.toArray(hourLabel.props.children).find((child) =>
    React.isValidElement(child),
  );
  const minute = React.Children.toArray(minuteLabel.props.children).find(
    (child) => React.isValidElement(child),
  );
  date.props.onChange({ target: { value: '2026-11-06' } });
  hour.props.onChange({ target: { value: '10' } });
  minute.props.onChange({ target: { value: '45' } });
  clear.props.onClick();
  assert.deepEqual(changes, [
    '2026-11-06T09:30',
    '2026-11-05T10:30',
    '2026-11-05T09:45',
    '',
  ]);
  assert.equal(date.props.id, 'starts');
  assert.equal(hour.props.id, 'starts-hour');
  assert.equal(minute.props.id, 'starts-minute');
});

test('日付未指定では時分を選べず、お知らせの試験区分は同じ数値IDでも区別する', () => {
  const Component = production('components/NoticeDateTimeField.tsx').fn(
    'NoticeDateTimeField',
    { React, ...controls },
  );
  const tree = Component({ id: 'starts', value: '', onChange() {} });
  const labels = React.Children.toArray(tree.props.children);
  for (const label of labels.slice(1, 3)) {
    const select = React.Children.toArray(label.props.children).find((child) =>
      React.isValidElement(child),
    );
    assert.equal(select.props.disabled, true);
  }
  const key = production('components/QuestionLinkPicker.tsx').variable(
    'recordKey',
    {},
  );
  assert.notEqual(
    key({ exam_type: 'first', question_id: 1 }),
    key({ exam_type: 'second', question_id: 1 }),
  );
});
