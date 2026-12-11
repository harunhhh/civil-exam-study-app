import { useId, useState, type ReactNode } from 'react';

export default function UserRegistrationMethods({
  manual,
  csv,
  disabled,
}: {
  manual: ReactNode;
  csv: ReactNode;
  disabled: boolean;
}) {
  const [method, setMethod] = useState<'manual' | 'csv'>('manual');
  const id = useId();
  return (
    <>
      <div className="users-view-tabs" role="group" aria-label="新規登録の方法">
        <button
          type="button"
          disabled={disabled}
          aria-pressed={method === 'manual'}
          aria-controls={`${id}-manual`}
          onClick={() => setMethod('manual')}
        >
          手入力
        </button>
        <button
          type="button"
          disabled={disabled}
          aria-pressed={method === 'csv'}
          aria-controls={`${id}-csv`}
          onClick={() => setMethod('csv')}
        >
          CSVで一括登録
        </button>
      </div>
      <div id={`${id}-manual`} hidden={method !== 'manual'}>
        {manual}
      </div>
      <div id={`${id}-csv`} hidden={method !== 'csv'}>
        {csv}
      </div>
    </>
  );
}
