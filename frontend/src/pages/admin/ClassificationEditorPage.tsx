import { useEffect, useRef, useState, type PointerEvent } from 'react';
import LearnerHeader from '../../components/LearnerHeader';
import FloatingNotice from '../../components/FloatingNotice';
import {
  Button,
  Dialog,
  DialogHeader,
  Field,
  Input,
  Message,
} from '../../components/ui';
import {
  createField,
  updateField,
  deleteField,
  saveFieldOrder,
} from '../../api/fields';
import {
  getClassifications,
  saveSubfield,
  deleteSubfield,
  saveSubfieldOrder,
  type ManagedSubfield,
} from '../../api/classifications';
import { sortFields, type ManagedField } from './fieldManagementPreview';
import { droppedOrder, type ClassificationDrag } from './classificationOrder';
import '../../styles/classification-editor.css';

type Edit = {
  kind: 'field' | 'subfield';
  id?: number;
  fieldId?: number;
  original: string;
};
function NameDialog({
  edit,
  busy,
  error,
  onSave,
  onClose,
  onDirty,
}: {
  edit: Edit;
  busy: boolean;
  error: string;
  onSave: (name: string) => void;
  onClose: () => void;
  onDirty: (dirty: boolean) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(edit.original);
  const title = `${edit.kind === 'field' ? '大分類' : '小分類'}${edit.id == null ? 'を追加' : 'を編集'}`;
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  function cancel() {
    if (
      busy ||
      (name !== edit.original &&
        !window.confirm('未保存の入力を破棄しますか？'))
    )
      return;
    onClose();
  }
  return (
    <Dialog
      ref={ref}
      size="content"
      className="classification-name-dialog"
      aria-labelledby="classification-name-title"
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
    >
      <DialogHeader
        titleId="classification-name-title"
        title={title}
        closeLabel="キャンセルして閉じる"
        onClose={cancel}
      />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSave(name);
        }}
      >
        <Field className="dialog-field">
          {edit.kind === 'field' ? '大分類名' : '小分類名'}
          <Input
            autoFocus
            required
            maxLength={100}
            value={name}
            disabled={busy}
            onChange={(event) => {
              setName(event.target.value);
              onDirty(event.target.value !== edit.original);
            }}
          />
        </Field>
        {error && <Message tone="error">{error}</Message>}
        <div className="classification-actions">
          <Button
            type="submit"
            variant="primary"
            className="dialog-primary"
            disabled={busy}
          >
            {busy ? '保存中…' : edit.id == null ? '追加する' : '保存する'}
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="mypage-back"
            disabled={busy}
            onClick={cancel}
          >
            キャンセル
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export default function ClassificationEditorPage({
  onBack,
  onHome,
  onMyPage,
  onExit,
  onAdmin,
}: {
  onBack: () => void;
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
  onAdmin: () => void;
}) {
  const [fields, setFields] = useState<ManagedField[]>([]);
  const [subfields, setSubfields] = useState<ManagedSubfield[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dragging, setDragging] = useState<ClassificationDrag | null>(null);
  const [over, setOver] = useState<ClassificationDrag | null>(null);
  const lock = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const drag = useRef<{
    source: ClassificationDrag;
    target: ClassificationDrag | null;
    x: number;
    y: number;
    active: boolean;
  } | null>(null);
  const ordered = sortFields(fields);
  const selected = ordered.find((row) => row.id === selectedId) ?? ordered[0];
  const children = subfields
    .filter((row) => row.fieldId === selected?.id)
    .sort((a, b) => a.order - b.order || a.id - b.id);
  const disabled = loading || busy || dragging != null;
  useEffect(() => {
    heading.current?.focus();
    window.scrollTo({ top: 0 });
    let active = true;
    getClassifications()
      .then((result) => {
        if (active) {
          setFields(result.fields);
          setSubfields(result.subfields);
        }
      })
      .catch((error) => {
        if (active)
          setError(
            error instanceof Error
              ? error.message
              : '分類を取得できませんでした。',
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty || busy) event.preventDefault();
    };
    const cancelDrag = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        drag.current = null;
        setDragging(null);
        setOver(null);
      }
    };
    window.addEventListener('beforeunload', warn);
    window.addEventListener('keydown', cancelDrag);
    return () => {
      window.removeEventListener('beforeunload', warn);
      window.removeEventListener('keydown', cancelDrag);
    };
  }, [dirty, busy]);
  function leave(action: () => void) {
    if (
      lock.current ||
      (dirty && !window.confirm('分類の未保存の入力を破棄して移動しますか？'))
    )
      return;
    action();
  }
  async function run(action: () => Promise<void>) {
    if (lock.current || loading) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (error) {
      setError(error instanceof Error ? error.message : '保存に失敗しました。');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function openEdit(value: Edit) {
    opener.current = document.activeElement as HTMLElement;
    setEdit(value);
    setDirty(false);
    setError('');
  }
  function closeEdit() {
    setEdit(null);
    setDirty(false);
    setError('');
    requestAnimationFrame(() => {
      if (opener.current?.isConnected) opener.current.focus();
      else heading.current?.focus();
    });
  }
  async function saveName(name: string) {
    if (!edit) return;
    await run(async () => {
      if (!name.trim() || name.trim().length > 100)
        throw new Error('名前は1〜100文字で入力してください。');
      if (edit.kind === 'field') {
        const existing = fields.find((row) => row.id === edit.id);
        if (edit.id != null && !existing)
          throw new Error(
            '対象の大分類が見つかりません。一覧を再読み込みしてください。',
          );
        const result = existing
          ? await updateField(existing, name)
          : await createField(
              name,
              Math.max(-1, ...fields.map((row) => row.order)) + 1,
            );
        setFields((rows) =>
          existing
            ? rows.map((row) => (row.id === result.id ? result : row))
            : [...rows, result],
        );
        setSelectedId(result.id);
      } else {
        const parent = fields.find((row) => row.id === edit.fieldId);
        const existing = subfields.find((row) => row.id === edit.id);
        if (!parent || (edit.id != null && !existing))
          throw new Error(
            '対象の分類が見つかりません。一覧を再読み込みしてください。',
          );
        const result = await saveSubfield(
          {
            fieldId: parent.id,
            name,
            theme: existing?.theme ?? parent.name,
            order:
              existing?.order ??
              Math.max(
                -1,
                ...subfields
                  .filter((row) => row.fieldId === parent.id)
                  .map((row) => row.order),
              ) + 1,
          },
          existing?.id,
        );
        setSubfields((rows) =>
          existing
            ? rows.map((row) => (row.id === result.id ? result : row))
            : [...rows, result],
        );
      }
      closeEdit();
      setNotice('分類を保存しました。');
    });
  }
  async function saveOrder(
    kind: 'field' | 'subfield',
    fieldId: number | null,
    ids: number[],
  ) {
    if (kind === 'field') {
      const byId = new Map(fields.map((row) => [row.id, row]));
      setFields(await saveFieldOrder(ids.map((id) => byId.get(id)!)));
    } else if (fieldId != null) {
      const result = await saveSubfieldOrder(fieldId, ids);
      setSubfields((rows) => [
        ...rows.filter((row) => row.fieldId !== fieldId),
        ...result,
      ]);
    }
    setNotice('表示順を保存しました。');
  }
  function move(source: ClassificationDrag, targetId: number) {
    const ids =
      source.kind === 'field'
        ? ordered.map((row) => row.id)
        : children.map((row) => row.id);
    const next = droppedOrder(ids, source, { ...source, id: targetId });
    if (next) void run(() => saveOrder(source.kind, source.fieldId, next));
  }
  function startDrag(
    event: PointerEvent<HTMLButtonElement>,
    source: ClassificationDrag,
  ) {
    if (disabled || edit || !event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      source,
      target: null,
      x: event.clientX,
      y: event.clientY,
      active: false,
    };
  }
  function dragMove(event: PointerEvent<HTMLButtonElement>) {
    const state = drag.current;
    if (!state) return;
    if (
      !state.active &&
      Math.hypot(event.clientX - state.x, event.clientY - state.y) < 8
    )
      return;
    state.active = true;
    setDragging(state.source);
    const row = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>('[data-classification-kind]');
    const target = row
      ? {
          kind: row.dataset.classificationKind as ClassificationDrag['kind'],
          id: Number(row.dataset.id),
          fieldId: row.dataset.fieldId ? Number(row.dataset.fieldId) : null,
        }
      : null;
    state.target =
      target &&
      target.kind === state.source.kind &&
      target.fieldId === state.source.fieldId
        ? target
        : null;
    setOver(state.target);
    const edge = 70;
    if (event.clientY < edge) window.scrollBy(0, -18);
    else if (event.clientY > window.innerHeight - edge) window.scrollBy(0, 18);
  }
  function endDrag(cancelled = false) {
    const state = drag.current;
    drag.current = null;
    setDragging(null);
    setOver(null);
    if (!cancelled && state?.active && state.target)
      move(state.source, state.target.id);
  }
  function handle(source: ClassificationDrag, name: string) {
    return (
      <button
        type="button"
        className="classification-drag-handle"
        aria-label={`${name}をドラッグして並び替え`}
        title="ドラッグして並び替え"
        disabled={loading || busy || edit != null}
        onPointerDown={(event) => startDrag(event, source)}
        onPointerMove={dragMove}
        onPointerUp={() => endDrag()}
        onPointerCancel={() => endDrag(true)}
        onLostPointerCapture={() => endDrag(true)}
      >
        ⠿
      </button>
    );
  }
  function orderButtons(
    source: ClassificationDrag,
    ids: number[],
    name: string,
  ) {
    const index = ids.indexOf(source.id);
    return (
      <div className="classification-order">
        <button
          type="button"
          disabled={disabled || index <= 0}
          aria-label={`${name}を上へ`}
          onClick={() => move(source, ids[index - 1])}
        >
          ↑
        </button>
        <button
          type="button"
          disabled={disabled || index < 0 || index >= ids.length - 1}
          aria-label={`${name}を下へ`}
          onClick={() => move(source, ids[index + 1])}
        >
          ↓
        </button>
      </div>
    );
  }
  async function remove(kind: 'field' | 'subfield', id: number, name: string) {
    const count = subfields.filter((row) => row.fieldId === id).length;
    if (
      !window.confirm(
        `${kind === 'field' ? '大分類' : '小分類'}「${name}」を削除しますか？${kind === 'field' ? `所属する小分類${count}件も削除されます。` : ''}問題が使っている場合は削除できません。`,
      )
    )
      return;
    await run(async () => {
      if (kind === 'field') {
        await deleteField(id);
        setFields((rows) => rows.filter((row) => row.id !== id));
        setSubfields((rows) => rows.filter((row) => row.fieldId !== id));
      } else {
        await deleteSubfield(id);
        setSubfields((rows) => rows.filter((row) => row.id !== id));
      }
      setNotice('分類を削除しました。');
    });
  }
  function rowClass(kind: 'field' | 'subfield', id: number) {
    return `classification-list-row ${kind === 'field' && selected?.id === id ? 'is-selected' : ''} ${dragging?.kind === kind && dragging.id === id ? 'is-dragging' : ''} ${over?.kind === kind && over.id === id && dragging?.id !== id ? 'is-drop-target' : ''}`;
  }
  return (
    <div className="home-page classification-page">
      <a className="skip-link" href="#classification-main">
        本文へ移動
      </a>
      <LearnerHeader
        activePage="admin"
        onHome={() => leave(onHome)}
        onMyPage={() => leave(onMyPage)}
        onExit={() => leave(onExit)}
        onAdminNavigate={() => leave(onAdmin)}
      />
      <main
        className="home-content classification-content"
        id="classification-main"
      >
        <div className="admin-title-row">
          <h1 ref={heading} data-page-title tabIndex={-1}>
            分類編集
          </h1>
          <Button
            type="button"
            variant="secondary"
            className="mypage-back"
            disabled={busy}
            onClick={() => leave(onBack)}
          >
            ← 問題追加・編集へ戻る
          </Button>
        </div>
        <p>
          大分類を選ぶと右側に小分類を表示します。⠿
          をドラッグして並び替え、名前の変更は「編集」から行えます。
        </p>
        <FloatingNotice
          message={
            loading
              ? '分類を読み込んでいます…'
              : busy
                ? '保存しています…'
                : edit
                  ? ''
                  : error || notice
          }
          error={!loading && !busy && !edit && Boolean(error)}
          persistent={loading || busy}
          onDismiss={() => setNotice('')}
        />
        {error && !edit && (
          <Button
            type="button"
            variant="secondary"
            className="mypage-back"
            disabled={disabled}
            onClick={() =>
              void run(async () => {
                const result = await getClassifications();
                setFields(result.fields);
                setSubfields(result.subfields);
                setNotice('一覧を再読み込みしました。');
              })
            }
          >
            一覧を再読み込み
          </Button>
        )}
        <div className="classification-columns">
          <section
            className="quiz-card"
            aria-labelledby="classification-fields-title"
          >
            <div className="classification-section-heading">
              <h2 id="classification-fields-title">
                大分類 <small>{fields.length}件</small>
              </h2>
              <Button
                type="button"
                variant="primary"
                className="dialog-primary"
                disabled={disabled}
                onClick={() => openEdit({ kind: 'field', original: '' })}
              >
                ＋ 大分類を追加
              </Button>
            </div>
            <div className="classification-field-list">
              {ordered.map((row) => (
                <div
                  key={row.id}
                  className={rowClass('field', row.id)}
                  data-classification-kind="field"
                  data-id={row.id}
                >
                  {handle(
                    { kind: 'field', id: row.id, fieldId: null },
                    row.name,
                  )}
                  <button
                    type="button"
                    className="classification-field-select"
                    aria-pressed={selected?.id === row.id}
                    disabled={disabled}
                    onClick={() => setSelectedId(row.id)}
                  >
                    <strong>{row.name}</strong>
                    <small>
                      小分類{' '}
                      {subfields.filter((sub) => sub.fieldId === row.id).length}
                      件
                    </small>
                    <span aria-hidden="true">→</span>
                  </button>
                  <div className="classification-row-actions">
                    <Button
                      type="button"
                      variant="secondary"
                      className="mypage-back"
                      disabled={disabled}
                      aria-label={`大分類「${row.name}」を編集`}
                      onClick={() =>
                        openEdit({
                          kind: 'field',
                          id: row.id,
                          original: row.name,
                        })
                      }
                    >
                      編集
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      className="classification-row-delete"
                      disabled={disabled}
                      aria-label={`大分類「${row.name}」を削除`}
                      onClick={() => void remove('field', row.id, row.name)}
                    >
                      削除
                    </Button>
                    {orderButtons(
                      { kind: 'field', id: row.id, fieldId: null },
                      ordered.map((row) => row.id),
                      row.name,
                    )}
                  </div>
                </div>
              ))}
              {!loading && !fields.length && (
                <p>「＋ 大分類を追加」から登録してください。</p>
              )}
            </div>
          </section>
          <section
            className="quiz-card"
            aria-labelledby="classification-subfields-title"
          >
            <div className="classification-section-heading">
              <h2 id="classification-subfields-title">
                小分類{' '}
                <small>
                  {selected
                    ? `${selected.name} ／ ${children.length}件`
                    : '大分類を選んでください'}
                </small>
              </h2>
              <Button
                type="button"
                variant="primary"
                className="dialog-primary"
                disabled={disabled || !selected}
                onClick={() => {
                  if (selected)
                    openEdit({
                      kind: 'subfield',
                      fieldId: selected.id,
                      original: '',
                    });
                }}
              >
                ＋ 小分類を追加
              </Button>
            </div>
            <div className="classification-field-list">
              {children.map((row) => (
                <div
                  key={row.id}
                  className={rowClass('subfield', row.id)}
                  data-classification-kind="subfield"
                  data-id={row.id}
                  data-field-id={row.fieldId}
                >
                  {handle(
                    { kind: 'subfield', id: row.id, fieldId: row.fieldId },
                    row.name,
                  )}
                  <strong className="classification-child-name">
                    {row.name}
                  </strong>
                  <div className="classification-row-actions">
                    <Button
                      type="button"
                      variant="secondary"
                      className="mypage-back"
                      disabled={disabled}
                      aria-label={`小分類「${row.name}」を編集`}
                      onClick={() =>
                        openEdit({
                          kind: 'subfield',
                          id: row.id,
                          fieldId: row.fieldId,
                          original: row.name,
                        })
                      }
                    >
                      編集
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      className="classification-row-delete"
                      disabled={disabled}
                      aria-label={`小分類「${row.name}」を削除`}
                      onClick={() => void remove('subfield', row.id, row.name)}
                    >
                      削除
                    </Button>
                    {orderButtons(
                      { kind: 'subfield', id: row.id, fieldId: row.fieldId },
                      children.map((row) => row.id),
                      row.name,
                    )}
                  </div>
                </div>
              ))}
              {selected && !loading && !children.length && (
                <p>「＋ 小分類を追加」から登録してください。</p>
              )}
            </div>
          </section>
        </div>
        <p className="chart-footnote">
          利用中の問題が使っている分類は削除できません。削除済みの問題だけが使っている場合は、その問題を未分類にして削除します。
        </p>
      </main>
      {edit && (
        <NameDialog
          edit={edit}
          busy={busy}
          error={error}
          onSave={(name) => void saveName(name)}
          onClose={closeEdit}
          onDirty={setDirty}
        />
      )}
    </div>
  );
}
