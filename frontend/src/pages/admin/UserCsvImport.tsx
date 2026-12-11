import { useRef, useState } from 'react';
import { Button, FileInput, Message } from '../../components/ui';
import { importUsersCsv, previewUsersCsv } from '../../api/users';
import type { PreviewUser, UserRole } from './userManagementPreview';

export default function UserCsvImport({
  live,
  locked,
  perform,
  onImported,
}: {
  live: boolean;
  locked: boolean;
  perform: (
    action: () => Promise<void>,
    failure: (messages: string[], error: unknown) => void,
  ) => Promise<void>;
  onImported: (users: PreviewUser[]) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<
    { email: string; name: string; role: UserRole }[]
  >([]);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  function clearSelection() {
    setRows([]);
    setFile(null);
    setError('');
    if (input.current) input.current.value = '';
  }

  function choose(files: File[]) {
    if (locked) return;
    clearSelection();
    if (files.length !== 1 || !files[0].name.toLowerCase().endsWith('.csv')) {
      setError('CSVファイルを1つ指定してください。');
      return;
    }
    if (files[0].size === 0 || files[0].size > 1024 * 1024) {
      setError('CSVは空でない1MB以内のファイルを指定してください。');
      return;
    }
    setFile(files[0]);
  }

  return (
    <div className="user-csv-import">
      <h3>CSVで一括登録</h3>
      <p className="chart-footnote">
        先頭行は login_id,name,password,role の順にしてください。login_id
        はメールアドレス、name は名前、password はパスワード、role
        は権限（1＝管理者、2＝学習者）です。UTF-8／CP932、1MB・500件まで。
      </p>
      <p className="chart-footnote">
        登録済み（削除済みを含む）のメールアドレスや入力エラーがある場合は、全件登録しません。
      </p>
      <div
        className={`user-csv-drop${dragging ? ' is-dragging' : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
          if (!locked) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          choose(Array.from(event.dataTransfer.files));
        }}
      >
        <p>CSVファイルをここにドラッグ＆ドロップ</p>
        <FileInput
          ref={input}
          aria-label="CSVファイル"
          accept=".csv,text/csv"
          disabled={locked}
          fileNames={file ? [file.name] : []}
          onRemoveFile={clearSelection}
          onChange={(event) => choose(Array.from(event.target.files ?? []))}
        />
      </div>
      <Button
        type="button"
        variant="primary"
        className="user-action"
        disabled={locked || !file}
        onClick={() => {
          if (!file) return;
          setError('');
          setRows([]);
          if (!live) {
            setError('CSVの確認・登録は通常ログイン後に利用できます。');
            return;
          }
          void perform(
            async () => setRows(await previewUsersCsv(file)),
            (messages) => setError(messages.join('\n')),
          );
        }}
      >
        内容を確認
      </Button>
      {rows.length > 0 && (
        <>
          <p role="status">
            {rows.length}件を登録します。パスワードは表示しません。
          </p>
          <div className="user-csv-preview">
            <table>
              <thead>
                <tr>
                  <th>メールアドレス</th>
                  <th>名前</th>
                  <th>権限</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.email}>
                    <td>{row.email}</td>
                    <td>{row.name}</td>
                    <td>{row.role === 'admin' ? '管理者' : '学習者'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button
            type="button"
            variant="primary"
            className="user-action"
            disabled={locked}
            onClick={() => {
              if (!file) return;
              setError('');
              void perform(
                async () => {
                  const users = await importUsersCsv(file);
                  clearSelection();
                  onImported(users);
                },
                (messages) => {
                  setRows([]);
                  setError(messages.join('\n'));
                },
              );
            }}
          >
            一括登録する（{rows.length}件）
          </Button>
        </>
      )}
      {error && (
        <Message tone="error" className="user-csv-error">
          {error}
        </Message>
      )}
    </div>
  );
}
