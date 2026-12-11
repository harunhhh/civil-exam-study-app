// 開発検証専用。実API・DBへは接続しない。
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AutoTextarea, Button, Select } from '../../src/components/ui';
import FloatingNotice from '../../src/components/FloatingNotice';
import '../../src/styles/theme.css';
import '../../src/styles/global.css';
import '../../src/styles/announcements.css';
import '../../src/styles/notice-actions.css';
import '../../src/styles/announcement-management.css';
import '../../src/styles/mock-exam-settings.css';
export function Probe() {
  const [value, setValue] = useState('0');
  const [count, setCount] = useState(6);
  const [notice, setNotice] = useState('お知らせを登録しました。');
  const [submitted, setSubmitted] = useState('');
  const choices = (size: number) =>
    Array.from({ length: size }, (_, i) => (
      <option key={i} value={String(i)}>
        候補{i + 1}
      </option>
    ));
  return (
    <main className="notice-management" style={{ padding: 16 }}>
      <h1>少数候補・通知・プレビュー確認</h1>
      <FloatingNotice
        message={notice}
        persistent
        onDismiss={() => setNotice('')}
      />
      <Button
        onClick={() =>
          setNotice('長い通知文でも閉じるボタンを押せます。'.repeat(8))
        }
      >
        長い通知を表示
      </Button>
      <Button onClick={() => setNotice('お知らせを登録しました。')}>
        通知を再表示
      </Button>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setSubmitted(
            JSON.stringify(
              Object.fromEntries(new FormData(event.currentTarget)),
            ),
          );
        }}
      >
        <Select
          label="5件の候補"
          name="small"
          value={value}
          onValueChange={setValue}
        >
          {choices(5)}
        </Select>
        <Select
          label="変動する候補"
          name="many"
          value={value}
          onValueChange={setValue}
        >
          {choices(count)}
        </Select>
        <Button onClick={() => setCount(5)}>候補を5件にする</Button>
        <Select
          label="少数でも検索を指定"
          searchable
          value={value}
          onValueChange={setValue}
        >
          {choices(2)}
        </Select>
        <Select
          label="多数でも検索を省略"
          searchable={false}
          value={value}
          onValueChange={setValue}
        >
          {choices(6)}
        </Select>
        <Button type="submit">フォームを確認</Button>
        <output aria-label="フォーム結果">{submitted}</output>
      </form>
      <section className="mock-settings mock-selected-details">
        <label>
          大問の問題文
          <AutoTextarea
            readOnly
            value={'土の構成を表した模式図の記号を用いて、正しいものを選んでください。\n\n土の構成の模式図\n'.repeat(
              3,
            )}
          />
        </label>
      </section>
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<Probe />);
