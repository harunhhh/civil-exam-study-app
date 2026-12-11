import { useEffect, useState } from 'react';
import { getAnnouncements, type Announcement } from '../api/announcements';
import AnnouncementLearningProgress from './AnnouncementLearningProgress';
import '../styles/notice-actions.css';
import { Field, Select } from './ui';
import { linkedQuestionLabel } from './announcementLinks';

export default function LinkedQuestionHomePanel() {
  const [items, setItems] = useState<Announcement[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [filter, setFilter] = useState('published');
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let alive = true;
    getAnnouncements(true, page, false, true, filter)
      .then((data) => {
        if (!alive) return;
        setItems(data.items);
        setMore(data.has_more);
        setError('');
      })
      .catch(() => {
        if (alive) setError('通常問題の配信状況を取得できませんでした。');
      });
    return () => {
      alive = false;
    };
  }, [page, retry, filter]);
  return (
    <section
      className="linked-question-home notice-management"
      aria-label="配信された通常問題"
    >
      <div className="mock-heading-row">
        <h3>配信された通常問題</h3>
        <a className="mock-home-action" href="/admin/announcements">
          お知らせ・ペア設定を管理
        </a>
      </div>
      <Field as="div" className="home-deadline-field">
        配信期限
        <Select
          label="配信期限"
          value={filter}
          onValueChange={(value) => {
            setFilter(value);
            setPage(1);
          }}
        >
          <option value="published">期限内</option>
          <option value="expired">期限切れ</option>
          <option value="all">すべて</option>
        </Select>
      </Field>
      {error && (
        <p role="alert">
          {error}
          <button type="button" onClick={() => setRetry((n) => n + 1)}>
            再読み込み
          </button>
        </p>
      )}
      {!error &&
        !items.some((item) => filter === 'all' || item.status === filter) && (
          <p>このページに該当する配信はありません。</p>
        )}
      {items
        .filter((item) => filter === 'all' || item.status === filter)
        .map((item) => (
          <article className="quiz-card" key={item.announcement_id}>
            <div className="mock-heading-row">
              <h4>{item.title}</h4>
              <span className="mock-feedback-badge">
                {item.status === 'expired' ? '期限切れ' : '期限内'}
              </span>
            </div>
            <p>
              リンクした問題：{linkedQuestionLabel(item)}（
              {item.first_exam_question_ids?.length ? '1次試験' : '2次試験'}）
            </p>
            <AnnouncementLearningProgress noticeId={item.announcement_id} />
          </article>
        ))}
      {(page > 1 || more) && (
        <div className="mock-heading-row">
          <button
            type="button"
            disabled={page === 1}
            onClick={() => setPage((n) => n - 1)}
          >
            前の配信
          </button>
          <span>{page}ページ</span>
          <button
            type="button"
            disabled={!more}
            onClick={() => setPage((n) => n + 1)}
          >
            次の配信
          </button>
        </div>
      )}
    </section>
  );
}
