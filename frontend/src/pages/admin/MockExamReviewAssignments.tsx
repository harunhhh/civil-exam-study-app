import { Button, Field, Input, SearchInput, Select } from '../../components/ui';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import {
  getReviewerAssignments,
  saveReviewerAssignments,
  getNoticeReviewerAssignments,
  getNoticeQuestionReviewerAssignments,
  saveNoticeReviewerAssignments,
  saveNoticeQuestionReviewerAssignments,
  type ReviewerAssignments,
} from '../../api/mockExams';
import { pairAssignments, type ReviewPair } from './mockExamBuilder';

function fromAssignments(data: ReviewerAssignments): ReviewPair[] {
  const pending = new Map(
    data.examinees
      .filter((row) => row.reviewer)
      .map((row) => [row.user_id, row.reviewer!.user_id]),
  );
  const pairs: ReviewPair[] = [];
  for (const [left, right] of pending) {
    if (!pending.has(left)) continue;
    const mutual = pending.get(right) === left;
    pairs.push({ left, right, mutual });
    pending.delete(left);
    if (mutual) pending.delete(right);
  }
  return pairs;
}
export default function MockExamReviewAssignments(props: {
  examId?: number;
  noticeId?: number;
  initialData?: ReviewerAssignments;
  onApply?: (
    assignments: {
      examinee_user_id: number;
      reviewer_user_id: number | null;
    }[],
    mode: 'peer' | 'individual',
  ) => void;
  onDirty: (dirty: boolean) => void;
  onBusy: (busy: boolean) => void;
  onSaved: (
    updatedAt: string,
    published: boolean,
    mode: 'peer' | 'individual',
  ) => void;
  onBack: () => void;
}) {
  const { examId, noticeId, initialData, onDirty, onBusy, onSaved, onBack } =
    props;
  const onApply = props?.onApply;
  const [data, setData] = useState<ReviewerAssignments | null>(
    initialData ?? null,
  );
  const [pairs, setPairs] = useState<ReviewPair[]>(() =>
    initialData ? fromAssignments(initialData) : [],
  );
  const [mode, setMode] = useState<'peer' | 'individual'>(
    initialData?.grading_mode ?? 'peer',
  );
  const [published, setPublished] = useState(
    initialData?.is_published ?? false,
  );
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const [search, setSearch] = useState('');
  const [view, setView] = useState('all');
  const [drag, setDrag] = useState<{ id: number; x: number; y: number } | null>(
    null,
  );
  const dragging = useRef<number | null>(null);
  useEffect(() => {
    if (initialData) return;
    let active = true;
    const fetcher = noticeId
      ? examId
        ? getNoticeReviewerAssignments(noticeId, examId)
        : getNoticeQuestionReviewerAssignments(noticeId)
      : examId
        ? getReviewerAssignments(examId)
        : Promise.reject(new Error('対象が指定されていません。'));
    fetcher
      .then((value) => {
        if (!active) return;
        setData(value);
        setPairs(fromAssignments(value));
        setPublished(value.is_published);
        setMode(value.grading_mode ?? 'peer');
        setError('');
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : '利用者を読み込めませんでした。',
          );
      });
    return () => {
      active = false;
    };
  }, [examId, noticeId, reload, initialData]);
  function change(next: ReviewPair[]) {
    setPairs(next);
    onDirty(true);
    setNotice('');
  }
  function place(index: number, side: 'left' | 'right', id: number | null) {
    if (working.current) return;
    if (id != null && pairs[index][side === 'left' ? 'right' : 'left'] === id) {
      setError('同じ人を左右に配置することはできません。');
      return;
    }
    change(
      pairs.map((pair, i) => (i === index ? { ...pair, [side]: id } : pair)),
    );
    setError('');
  }
  function startDrag(event: PointerEvent<HTMLButtonElement>, id: number) {
    if (event.button !== 0 || busy) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = id;
    setDrag({ id, x: event.clientX, y: event.clientY });
  }
  const users = data?.candidates ?? [];
  const visible = users
    .filter(
      (person) =>
        (view !== 'studying' || person.is_studying) &&
        person.name.includes(search),
    )
    .sort(
      (a, b) =>
        Number(b.is_studying) - Number(a.is_studying) || a.user_id - b.user_id,
    );
  const paired = new Set(
    pairs
      .flatMap((pair) => (pair.mutual ? [pair.left, pair.right] : [pair.left]))
      .filter((id) => id != null),
  );
  return (
    <section className="mock-review-settings">
      <div className="mock-heading-row">
        <div>
          <h2>
            {noticeId
              ? 'このお知らせの採点ペアと公開設定'
              : '採点ペアと公開設定'}
          </h2>
          {noticeId && data && (
            <p>
              {data.notice_title} ／ {data.title}
            </p>
          )}
          {noticeId && (
            <p>
              このお知らせの受験・回答・採点ペアだけに適用します。管理者・休止中の人は採点者として設定できます。相互設定でも、その人の受験は作成しません。
            </p>
          )}
          {noticeId && data && !data.is_notice_scoped && (
            <p>
              保存すると現在の出題設定から独立した配信を作成します。以前の受験・回答はそのまま残ります。
            </p>
          )}
          <p>
            {mode === 'peer'
              ? '左右に利用者を配置してペアを作ります。ペアを組まない人の回答は管理者が確認・採点します。'
              : '個人で問題を解き、解答例を確認しながら学習する試験を作成します。'}
          </p>
        </div>
        <Button type="button" disabled={busy} onClick={onBack}>
          {noticeId ? 'お知らせに戻る' : '問題を選ぶに戻る'}
        </Button>
      </div>
      {error && (
        <>
          <p role="alert" className="mock-error">
            {error}
          </p>
          {noticeId && data && (
            <Button
              type="button"
              disabled={busy}
              onClick={() => {
                if (
                  !window.confirm(
                    '入力中のペア設定を破棄して再読み込みしますか？',
                  )
                )
                  return;
                onDirty(false);
                setData(null);
                setReload((value) => value + 1);
              }}
            >
              設定を再読み込み
            </Button>
          )}
        </>
      )}
      {notice && <p role="status">{notice}</p>}
      {!data ? (
        <>
          <p role="status">利用者を読み込み中…</p>
          <Button type="button" onClick={() => setReload((v) => v + 1)}>
            再読み込み
          </Button>
        </>
      ) : (
        <>
          <section className="quiz-card">
            <h3>学習モード</h3>
            <Field as="div">
              この模擬試験の使い方
              <Select
                label="この模擬試験の使い方"
                value={mode}
                disabled={busy}
                onValueChange={(value) => {
                  setMode(value as 'peer' | 'individual');
                  onDirty(true);
                }}
              >
                <option value="peer">ペアで採点する</option>
                <option value="individual">個人で学習する</option>
              </Select>
            </Field>
            <p>
              {mode === 'peer'
                ? 'ペアで記述の回答を採点します。未設定の人は管理者が担当します。'
                : '自分で問題を解き、終了後に解答例を見て振り返ります。ペアの採点通知は出しません。'}
            </p>
          </section>
          <div className="mock-review-board" data-study-mode={mode}>
            <aside className="mock-review-people">
              <h3>利用者一覧</h3>
              <Field as="div">
                表示
                <Select
                  label="表示"
                  value={view}
                  onValueChange={(value) => setView(value)}
                >
                  <option value="studying">学習中のみ</option>
                  <option value="all">全員</option>
                </Select>
              </Field>
              <label>
                名前で検索
                <SearchInput
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
              <p>{visible.length}人</p>
              {visible.map((person) => (
                <div
                  className="mock-person"
                  key={person.user_id}
                  data-pair-color={
                    pairs.findIndex(
                      (p) =>
                        p.left === person.user_id || p.right === person.user_id,
                    ) < 0
                      ? undefined
                      : pairs.findIndex(
                          (p) =>
                            p.left === person.user_id ||
                            p.right === person.user_id,
                        ) % 6
                  }
                >
                  {pairs.some(
                    (p) =>
                      p.left === person.user_id || p.right === person.user_id,
                  ) && (
                    <span className="mock-person-pair">
                      ペア
                      {pairs.findIndex(
                        (p) =>
                          p.left === person.user_id ||
                          p.right === person.user_id,
                      ) + 1}
                    </span>
                  )}
                  <span>
                    {person.name}
                    <small>
                      {person.role === 'admin'
                        ? '管理者'
                        : person.is_studying
                          ? '学習中'
                          : '学習休止中'}
                    </small>
                  </span>
                  <Button
                    type="button"
                    disabled={busy}
                    className="mock-drag-handle"
                    aria-label={`${person.name}をペアへ移動`}
                    onPointerDown={(e) => startDrag(e, person.user_id)}
                    onPointerMove={(e) => {
                      if (dragging.current != null)
                        setDrag({
                          id: dragging.current,
                          x: e.clientX,
                          y: e.clientY,
                        });
                    }}
                    onPointerUp={(e) => {
                      const target = document
                        .elementFromPoint(e.clientX, e.clientY)
                        ?.closest<HTMLElement>('[data-pair-index]');
                      if (
                        dragging.current != null &&
                        target?.dataset.pairIndex != null
                      )
                        place(
                          Number(target.dataset.pairIndex),
                          target.dataset.pairSide as 'left' | 'right',
                          dragging.current,
                        );
                      dragging.current = null;
                      setDrag(null);
                    }}
                    onPointerCancel={() => {
                      dragging.current = null;
                      setDrag(null);
                    }}
                  >
                    ⠿
                  </Button>
                </div>
              ))}
            </aside>
            <div className="mock-pair-list">
              <div className="mock-heading-row">
                <h3>採点ペア {pairs.length}組</h3>
                <Button
                  variant="primary"
                  className="mock-primary"
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    change([
                      ...pairs,
                      { left: null, right: null, mutual: true },
                    ])
                  }
                >
                  ＋ ペアを追加
                </Button>
              </div>
              <p>
                名前を左右の枠へドラッグしてください。プルダウンでも選べます。
              </p>
              {pairs.map((pair, index) => (
                <article
                  className="mock-pair-card"
                  data-pair-color={index % 6}
                  key={index}
                >
                  <div className="mock-heading-row">
                    <h4>ペア{index + 1}</h4>
                    <Button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        change(pairs.filter((_, i) => i !== index))
                      }
                    >
                      このペアを削除
                    </Button>
                  </div>
                  <div className="mock-pair-sides">
                    {(['left', 'right'] as const).map((side) => (
                      <Field
                        as="div"
                        className="mock-pair-drop"
                        data-pair-index={index}
                        data-pair-side={side}
                        key={side}
                      >
                        {side === 'left' ? '左の人' : '右の人'}
                        <Select
                          label={`ペア${index + 1}・${side === 'left' ? '左の人' : '右の人'}`}
                          disabled={busy}
                          value={pair[side] ?? ''}
                          onValueChange={(value) =>
                            place(index, side, value ? Number(value) : null)
                          }
                        >
                          <option value="">ここに利用者を配置</option>
                          {users.map((person) => (
                            <option
                              value={person.user_id}
                              key={person.user_id}
                              disabled={
                                pair[side === 'left' ? 'right' : 'left'] ===
                                person.user_id
                              }
                            >
                              {person.name}
                              {person.role === 'admin'
                                ? '（管理者）'
                                : person.is_studying
                                  ? ''
                                  : '（休止中）'}
                            </option>
                          ))}
                        </Select>
                      </Field>
                    ))}
                  </div>
                  <label className="mock-check">
                    <Input
                      type="checkbox"
                      disabled={busy}
                      checked={pair.mutual}
                      onChange={(e) =>
                        change(
                          pairs.map((value, i) =>
                            i === index
                              ? { ...value, mutual: e.target.checked }
                              : value,
                          ),
                        )
                      }
                    />
                    互いに採点する
                  </label>
                  {!pair.mutual && (
                    <small>左の人の回答を、右の人が採点します。</small>
                  )}
                </article>
              ))}
              {!pairs.length && (
                <p>
                  ペアはまだありません。「ペアを追加」から設定できます。全員を管理者が採点する場合は追加せず保存できます。
                </p>
              )}
              <p>
                ペア未設定の学習中の人：
                {
                  users.filter(
                    (p) =>
                      p.role === 'learner' &&
                      p.is_studying &&
                      !paired.has(p.user_id),
                  ).length
                }
                人。管理者はペアの有無にかかわらず全員の回答を確認できます。
              </p>
              <section className="quiz-card">
                <h3>公開設定</h3>
                <label className="mock-check">
                  <Input
                    type="checkbox"
                    disabled={busy}
                    checked={published}
                    onChange={(e) => {
                      setPublished(e.target.checked);
                      onDirty(true);
                    }}
                  />
                  公開する
                </label>
                <p>
                  公開するとホームから受験できます。未選択の問題がある場合は公開できません。
                </p>
              </section>
              <div className="mock-actions">
                <Button
                  variant="primary"
                  type="button"
                  className="mock-primary"
                  disabled={busy}
                  onClick={async () => {
                    if (working.current) return;
                    let rows;
                    try {
                      rows = mode === 'peer' ? pairAssignments(pairs) : [];
                      if (noticeId) {
                        const eligible = new Set(
                          data.examinees.map((row) => row.user_id),
                        );
                        rows = rows.filter((row) =>
                          eligible.has(row.examinee_user_id),
                        );
                      }
                    } catch (reason) {
                      setError(
                        reason instanceof Error
                          ? reason.message
                          : 'ペアを確認してください。',
                      );
                      return;
                    }
                    const assigned = new Set(
                      rows.map((row) => row.examinee_user_id),
                    );
                    const resets = (mode === 'peer' ? data.examinees : [])
                      .filter((row) => !assigned.has(row.user_id))
                      .map((row) => ({
                        examinee_user_id: row.user_id,
                        reviewer_user_id: null,
                      }));
                    working.current = true;
                    setBusy(true);
                    onBusy(true);
                    setError('');
                    try {
                      if (typeof onApply === 'function') {
                        onApply([...rows, ...resets], mode);
                        onDirty(false);
                        onSaved(data.updated_at, published, mode);
                        setNotice('採点ペアの設定を反映しました。');
                        return;
                      }
                      const value = noticeId
                        ? examId
                          ? await saveNoticeReviewerAssignments(
                              noticeId,
                              examId,
                              data,
                              [...rows, ...resets],
                              published,
                              mode,
                            )
                          : await saveNoticeQuestionReviewerAssignments(
                              noticeId,
                              data,
                              [...rows, ...resets],
                              published,
                              mode,
                            )
                        : await saveReviewerAssignments(
                            examId!,
                            [...rows, ...resets],
                            data.updated_at,
                            published,
                            mode,
                          );
                      setData(value);
                      if (noticeId) setPairs(fromAssignments(value));
                      onDirty(false);
                      onSaved(
                        value.updated_at,
                        value.is_published,
                        value.grading_mode ?? mode,
                      );
                      setNotice(
                        noticeId
                          ? 'このお知らせのペア設定を保存しました。'
                          : '模擬試験の作成が完了しました。',
                      );
                    } catch (reason) {
                      setError(
                        reason instanceof Error
                          ? reason.message
                          : '保存できませんでした。入力は保持しています。',
                      );
                    } finally {
                      working.current = false;
                      setBusy(false);
                      onBusy(false);
                    }
                  }}
                >
                  {busy
                    ? '保存中…'
                    : noticeId
                      ? 'ペア設定を保存する'
                      : 'これで模擬試験を作成する'}
                </Button>
              </div>
            </div>
          </div>
        </>
      )}
      {drag && (
        <div
          className="mock-drag-preview"
          style={{ left: drag.x + 12, top: drag.y + 12 }}
        >
          {users.find((person) => person.user_id === drag.id)?.name}
        </div>
      )}
    </section>
  );
}
