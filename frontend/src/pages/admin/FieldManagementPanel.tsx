import FieldOrderDialog from './FieldOrderDialog';
import { useState } from 'react';
import { Button, Field, Input } from '../../components/ui';
import {
  sortFields,
  fieldUsage,
  fieldDeleteReason,
  type ManagedField,
} from './fieldManagementPreview';
import type { EditableQuestion } from './questionEditPreview';
export default function FieldManagementPanel({
  fields,
  questions,
  onAdd,
  onRename,
  onOrderSave,
  onDelete,
  onDirty,
  live = false,
}: {
  live?: boolean;
  fields: ManagedField[];
  questions: EditableQuestion[];
  onAdd: (name: string) => boolean | Promise<boolean>;
  onRename: (id: number, name: string) => boolean | Promise<boolean>;
  onOrderSave: (fields: ManagedField[]) => void | boolean | Promise<boolean>;
  onDelete: (id: number) => boolean | Promise<boolean>;
  onDirty: (dirty: boolean) => void;
}) {
  const [showOrderDialog, setShowOrderDialog] = useState(false);
  const [newName, setNewName] = useState('');
  const [names, setNames] = useState<Record<number, string>>({});
  const ordered = sortFields(fields);
  function reportDirty(name: string, rows: Record<number, string>) {
    onDirty(
      Boolean(name) ||
        fields.some(
          (field) =>
            rows[field.id] !== undefined && rows[field.id] !== field.name,
        ),
    );
  }
  function clearRow(id: number) {
    const next = { ...names };
    delete next[id];
    setNames(next);
    reportDirty(newName, next);
  }
  return (
    <details className="quiz-card field-management-panel">
      <summary>
        分野を管理する <span>追加・名前変更・並び替え・削除</span>
      </summary>
      <p className="chart-footnote">
        {live
          ? '変更をDBに保存します。'
          : 'この画面内のプレビューに反映します。'}
        利用中の問題が残る分野は削除できません。削除済みの問題だけなら、その問題を未分類にして削除します。
      </p>
      <div
        className="field-order-overview"
        aria-label="現在の分野プルダウンの表示順"
      >
        <strong>現在の並び順</strong>
        <ol>
          {ordered.map((field, index) => (
            <li key={field.id}>
              <span>{index + 1}</span>
              {field.name}
            </li>
          ))}
        </ol>
        <Button
          className="mypage-back"
          type="button"
          variant="secondary"
          disabled={ordered.length < 2}
          onClick={() => setShowOrderDialog(true)}
        >
          表示順を変更
        </Button>
      </div>
      <form
        className="field-add-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (await onAdd(newName)) {
            setNewName('');
            reportDirty('', names);
          }
        }}
      >
        <Field>
          新しい分野名
          <Input
            type="text"
            maxLength={100}
            value={newName}
            onChange={(event) => {
              setNewName(event.target.value);
              reportDirty(event.target.value, names);
            }}
            placeholder="分野名を入力"
          />
        </Field>
        <Button className="dialog-primary" type="submit" variant="primary">
          {live ? '追加' : '追加（プレビュー内）'}
        </Button>
      </form>
      <ul className="managed-field-list">
        {ordered.map((field, index) => {
          const usage = fieldUsage(questions, field.id);
          const reason = fieldDeleteReason(questions, field.id);
          return (
            <li key={field.id}>
              <form
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (await onRename(field.id, names[field.id] ?? field.name))
                    clearRow(field.id);
                }}
              >
                <Field>
                  {index + 1}. 分野名
                  <Input
                    type="text"
                    maxLength={100}
                    value={names[field.id] ?? field.name}
                    onChange={(event) => {
                      const next = { ...names, [field.id]: event.target.value };
                      setNames(next);
                      reportDirty(newName, next);
                    }}
                  />
                </Field>
                <Button
                  className="mypage-back"
                  type="submit"
                  variant="secondary"
                >
                  名前を保存
                </Button>
              </form>
              <div className="field-order-actions">
                <Button
                  type="button"
                  variant="danger"
                  aria-describedby={`field-delete-reason-${field.id}`}
                  onClick={async () => {
                    if (await onDelete(field.id)) clearRow(field.id);
                  }}
                >
                  削除
                </Button>
              </div>
              <p>
                利用中 {usage.active}問 ／ 削除済み {usage.deleted}問
              </p>
              <p
                className="field-delete-reason"
                id={`field-delete-reason-${field.id}`}
              >
                {reason ??
                  (usage.deleted
                    ? `削除できます。削除済みの問題${usage.deleted}問は未分類になります。`
                    : '問題がないため削除できます。')}
              </p>
            </li>
          );
        })}
      </ul>
      {showOrderDialog && (
        <FieldOrderDialog
          fields={fields}
          live={live}
          onSave={onOrderSave}
          onClose={() => setShowOrderDialog(false)}
        />
      )}
    </details>
  );
}
