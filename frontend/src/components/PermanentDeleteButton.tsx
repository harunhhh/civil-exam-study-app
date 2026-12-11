import './PermanentDeleteButton.css';
import { useEffect, useId, useRef, useState } from 'react';
import { api } from '../api/client';
import { Button, Dialog, DialogHeader } from './ui';

type Impact = {
  title: string;
  fingerprint: string;
  related: { label: string; count: number }[];
  blockers: string[];
  retained?: { label: string; count: number }[];
};
export default function PermanentDeleteButton({
  kind,
  recordId,
  onDeleted,
  disabled = false,
}: {
  kind:
    | 'users'
    | 'questions'
    | 'first-questions'
    | 'announcements'
    | 'mock-exams'
    | 'reports';
  recordId: number;
  onDeleted: () => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [impact, setImpact] = useState<Impact | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const working = useRef(false);
  const titleId = useId();
  const path = `/admin/deleted-records/${kind}/${recordId}`;
  useEffect(() => {
    if (!open) return;
    let active = true;
    dialog.current?.showModal();
    api<Impact>(path)
      .then((value) => {
        if (active) {
          setImpact(value);
          setError('');
        }
      })
      .catch((reason) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : '削除の影響を取得できませんでした。',
          );
      });
    return () => {
      active = false;
    };
  }, [open, path, retry]);
  return (
    <>
      <Button
        type="button"
        variant="secondary"
        className="permanent-delete-action"
        disabled={disabled}
        onClick={() => {
          setImpact(null);
          setError('');
          setOpen(true);
        }}
      >
        完全削除
      </Button>
      {open && (
        <Dialog
          ref={dialog}
          aria-labelledby={titleId}
          onClose={(event) => {
            event.stopPropagation();
            setOpen(false);
          }}
          onCancel={(event) => {
            if (working.current) event.preventDefault();
          }}
        >
          <DialogHeader
            titleId={titleId}
            title="対象を完全削除"
            closeDisabled={busy}
            closeLabel="閉じる"
            onClose={() => {
              if (!working.current) dialog.current?.close();
            }}
          />
          {error && <p role="alert">{error}</p>}
          {!impact ? (
            <>
              <p role="status">削除の影響を確認しています…</p>
              <Button type="button" onClick={() => setRetry((n) => n + 1)}>
                再読み込み
              </Button>
            </>
          ) : (
            <>
              <h3>{impact.title}</h3>
              <p>元に戻せません。次の対象と関連記録が削除されます。</p>
              <ul>
                {impact.related.map((row) => (
                  <li key={row.label}>
                    {row.label}：{row.count}件
                  </li>
                ))}
              </ul>
              {impact.blockers.map((reason) => (
                <p role="alert" key={reason}>
                  {reason}
                </p>
              ))}
              {!!impact.retained?.length && (
                <>
                  <p>
                    次の記録は残し、削除する対象との関連づけだけを外します。
                  </p>
                  <ul>
                    {impact.retained.map((row) => (
                      <li key={row.label}>
                        {row.label}：{row.count}件
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <Button
                type="button"
                variant="secondary"
                className="permanent-delete-action"
                disabled={busy || impact.blockers.length > 0}
                onClick={async () => {
                  if (working.current) return;
                  working.current = true;
                  setBusy(true);
                  setError('');
                  try {
                    await api(path, {
                      method: 'DELETE',
                      body: JSON.stringify({
                        fingerprint: impact.fingerprint,
                        confirmation: true,
                      }),
                    });
                    dialog.current?.close();
                    onDeleted();
                  } catch (reason) {
                    setImpact(null);
                    setError(
                      reason instanceof Error
                        ? reason.message
                        : '完全削除できませんでした。',
                    );
                  } finally {
                    working.current = false;
                    setBusy(false);
                  }
                }}
              >
                {busy ? '完全削除中…' : 'この1件を完全削除する'}
              </Button>
            </>
          )}
          <Button
            type="button"
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            キャンセル
          </Button>
        </Dialog>
      )}
    </>
  );
}
