import { useEffect, useRef, useState } from 'react';
import { Button, Dialog, DialogHeader } from '../../components/ui';
import {
  sortFields,
  moveField,
  type ManagedField,
} from './fieldManagementPreview';
export default function FieldOrderDialog({
  fields,
  onSave,
  onClose,
  live = false,
}: {
  live?: boolean;
  fields: ManagedField[];
  onSave: (fields: ManagedField[]) => void | boolean | Promise<boolean>;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [order, setOrder] = useState(() =>
    sortFields(fields).map((field) => ({ ...field })),
  );
  const [draggedId, setDraggedId] = useState<number | null>(null);
  const [targetId, setTargetId] = useState<number | null>(null);
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);
  function move(id: number, position: number) {
    if (savingRef.current) return;
    const next = moveField(order, id, position);
    setOrder(next);
    const field = next.find((row) => row.id === id);
    if (field) setMessage(`${field.name}を${position + 1}番目に移動しました。`);
  }
  function cancel() {
    if (savingRef.current) return;
    dialogRef.current?.close();
  }
  return (
    <Dialog
      className="field-order-dialog"
      ref={dialogRef}
      onClose={onClose}
      onCancel={(event) => {
        if (savingRef.current) event.preventDefault();
      }}
      aria-labelledby="field-order-dialog-title"
      aria-describedby="field-order-help"
    >
      <fieldset className="edit-content-fieldset" disabled={saving}>
        <legend className="visually-hidden">分野の並び順</legend>
        <DialogHeader
          titleId="field-order-dialog-title"
          title="分野の表示順を変更"
          closeLabel="並び替えをキャンセルして閉じる"
          onClose={cancel}
        />
        <p id="field-order-help">
          この一覧の上から順に、分野プルダウンへ表示されます。パソコンでは行をドラッグできます。スマホやキーボードでは「上へ・下へ」を使ってください。
        </p>
        <ol className="field-sort-list">
          {order.map((field, index) => (
            <li
              key={field.id}
              draggable={!saving}
              onDragStart={(event) => {
                event.dataTransfer.setData('text/plain', String(field.id));
                event.dataTransfer.effectAllowed = 'move';
                setDraggedId(field.id);
              }}
              onDragEnd={() => {
                setDraggedId(null);
                setTargetId(null);
              }}
              onDragOver={(event) => {
                if (draggedId === null) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                setTargetId(field.id);
              }}
              onDrop={(event) => {
                event.preventDefault();
                const id = Number(event.dataTransfer.getData('text/plain'));
                if (
                  draggedId !== null &&
                  id === draggedId &&
                  order.some((item) => item.id === id)
                )
                  move(id, index);
                setDraggedId(null);
                setTargetId(null);
              }}
              className={`${draggedId === field.id ? 'is-dragging' : ''} ${targetId === field.id && draggedId !== field.id ? 'is-drop-target' : ''}`}
            >
              <span className="field-drag-handle" aria-hidden="true">
                ☰
              </span>
              <span className="field-sort-number" aria-hidden="true">
                {index + 1}
              </span>
              <strong>{field.name}</strong>
              <div className="field-sort-buttons">
                <Button
                  className="mypage-back"
                  type="button"
                  variant="secondary"
                  disabled={index === 0}
                  aria-label={`${field.name}を上へ移動`}
                  onClick={() => move(field.id, index - 1)}
                >
                  ↑ 上へ
                </Button>
                <Button
                  className="mypage-back"
                  type="button"
                  variant="secondary"
                  disabled={index === order.length - 1}
                  aria-label={`${field.name}を下へ移動`}
                  onClick={() => move(field.id, index + 1)}
                >
                  ↓ 下へ
                </Button>
              </div>
            </li>
          ))}
        </ol>
        <p className="field-sort-status" role="status">
          {message}
        </p>
        <div className="question-editor-actions">
          <Button
            className="mypage-back"
            type="button"
            variant="secondary"
            onClick={cancel}
          >
            キャンセル
          </Button>
          <Button
            className="dialog-primary"
            type="button"
            variant="primary"
            onClick={async () => {
              if (savingRef.current) return;
              savingRef.current = true;
              setSaving(true);
              setMessage('保存しています…');
              try {
                const result = await onSave(order);
                if (result !== false) dialogRef.current?.close();
                else
                  setMessage(
                    '保存できませんでした。閉じた後に画面のエラー内容を確認してください。並び替え案は残っています。',
                  );
              } catch (error) {
                setMessage(
                  error instanceof Error
                    ? error.message
                    : '保存できませんでした。',
                );
              } finally {
                savingRef.current = false;
                setSaving(false);
              }
            }}
          >
            この順番で保存
          </Button>
        </div>
        <p className="chart-footnote">
          保存するまで元の順番は変わりません。
          {live
            ? '保存するとDBに反映します。'
            : '今回はプレビュー内だけに反映します。'}
        </p>
      </fieldset>
    </Dialog>
  );
}
