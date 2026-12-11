import PermanentDeleteButton from '../../components/PermanentDeleteButton';
import {
  AutoTextarea,
  Button,
  EmptyState,
  Field,
  Input,
  Message,
  Select,
} from '../../components/ui';
import ExperiencePaper from '../../components/ExperiencePaper';
import { useEffect, useRef, useState } from 'react';
import {
  getMockExams,
  saveMockExam,
  setMockPublication,
  type MockExam,
} from '../../api/mockExams';
import {
  getAdminExperienceFormats,
  type ExperienceFormat,
} from '../../api/experience';
import {
  candidateFromRecord,
  getImportClassifications,
  type Candidate,
  type WorkspaceRecord,
} from '../../api/importWorkspace';
import { getQuestionsByIds } from '../../api/questionSearch';
import type { QuestionCache } from '../../hooks/useQuestionSearch';
import LearnerHeader from '../../components/LearnerHeader';
import { usePreviewAccess } from '../../components/PreviewAccessContext';
import { useHistoryLeave } from '../../navigation/usePageRoute';
import { QuestionPreview as ImportQuestionPreview } from '../../components/question';
import MockExamQuestionPicker from './MockExamQuestionPicker';
import MockExamRandomFill from './MockExamRandomFill';
import { randomFill } from './mockRandomFill';
import { sourceTitle, scopedRecord } from './mockExamSources';
import MockExamQuestionDetails from './MockExamQuestionDetails';
import {
  defaultSections,
  resizeItems,
  sectionLabel,
  validateSections,
  overlaps,
  type ExamGrade,
  type ExamItem,
  type ExamSection,
  type ExamStage,
  type SectionKey,
} from './mockExamBuilder';
import '../../styles/paired-import.css';
import '../../styles/mock-exam-settings.css';

type Draft = {
  title: string;
  grade: ExamGrade;
  stage: ExamStage;
  sections: ExamSection[];
  published: boolean;
  mode: 'peer' | 'individual';
  updatedAt?: string;
};
const empty = (): Draft => ({
  title: '',
  grade: '2',
  stage: '2',
  sections: defaultSections('2', '2'),
  published: false,
  mode: 'peer',
});
const slotKey = (item: ExamItem | null | undefined) =>
  item
    ? JSON.stringify([
        item.question_id,
        item.first_exam_question_id ?? null,
        item.experience_format_id,
        item.sub_question_number ?? null,
      ])
    : '';
export default function A10MockExamsPage(props: {
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
}) {
  const { onAdmin, currentUser } = usePreviewAccess();
  const [draft, setDraft] = useState<Draft>(empty);
  const editorHeading = useRef<HTMLHeadingElement>(null);
  const savedList = useRef<HTMLElement>(null);
  const [editing, setEditing] = useState<number>();
  const [dirty, setDirty] = useState(false);
  const [pairDirty, setPairDirty] = useState(false);
  const [step, setStep] = useState<'settings' | 'questions'>('settings');
  const [selected, setSelected] = useState(0);
  const [part, setPart] = useState<SectionKey>('main');
  const [items, setItems] = useState<MockExam[]>([]);
  const [savedSections, setSavedSections] = useState<ExamSection[]>([]);
  const [page, setPage] = useState(1);
  const [publicationFilter, setPublicationFilter] = useState('all');
  const [more, setMore] = useState(false);
  // 全問題は読まず、選んだ問題や選択済みの問題だけを試験区分ごとに覚えておく
  const [known, setKnown] = useState<Record<'1' | '2', WorkspaceRecord[]>>({
    '1': [],
    '2': [],
  });
  const records = known[draft.stage];
  // 問題選択で読み込んだ問題は、この画面を離れるまで条件ごとに覚えておく
  const [questionCache] = useState<QuestionCache>(() => new Map());
  function remember(stage: '1' | '2', rows: WorkspaceRecord[]) {
    if (!rows.length) return;
    setKnown((current) => ({
      ...current,
      [stage]: [
        ...current[stage].filter(
          (row) => !rows.some((value) => value.question_id === row.question_id),
        ),
        ...rows,
      ],
    }));
  }
  const [formats, setFormats] = useState<ExperienceFormat[]>([]);
  const [fields, setFields] = useState<{ id: number; name: string }[]>([]);
  const [subfields, setSubfields] = useState<
    { id: number; field_id: number; name: string }[]
  >([]);
  const [ready, setReady] = useState(false);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [listError, setListError] = useState('');
  const [picker, setPicker] = useState(false);
  const [preview, setPreview] = useState<Candidate | null>(null);
  function leave(action: () => void) {
    if (working.current || busy) return;
    if (
      (dirty || pairDirty) &&
      !window.confirm('保存していない変更を破棄して移動しますか？')
    )
      return;
    action();
  }
  useHistoryLeave(leave);
  useEffect(() => {
    if (!dirty && !pairDirty && !busy) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty, pairDirty, busy]);
  useEffect(() => {
    let active = true;
    Promise.all([getImportClassifications(), getAdminExperienceFormats()])
      .then(([classifications, templates]) => {
        if (!active) return;
        setFields(classifications.fields);
        setSubfields(classifications.subfields);
        setFormats(templates);
        setReady(true);
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(
            reason instanceof Error
              ? reason.message
              : '問題を読み込めませんでした。',
          );
          setNotice('');
        }
      });
    return () => {
      active = false;
    };
  }, [reload]);
  // 編集中の模擬試験に入っている問題のうち、まだ読んでいないものだけをIDで読む
  const missing = [
    ...new Set(
      draft.sections.flatMap((s) =>
        s.items.flatMap((item) => {
          const id =
            draft.stage === '1'
              ? (item?.first_exam_question_id ?? item?.question_id)
              : item?.question_id;
          return id && !records.some((row) => row.question_id === id)
            ? [id]
            : [];
        }),
      ),
    ),
  ].sort((a, b) => a - b);
  const missingKey = `${draft.stage}:${missing.join(',')}`;
  useEffect(() => {
    const [stage, list] = missingKey.split(':') as ['1' | '2', string];
    if (!list) return;
    let active = true;
    getQuestionsByIds(stage, list.split(',').map(Number))
      .then((rows) => {
        if (active) remember(stage, rows);
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(
            reason instanceof Error
              ? reason.message
              : '選択済みの問題を読み込めませんでした。',
          );
          setNotice('');
        }
      });
    return () => {
      active = false;
    };
  }, [missingKey]);
  useEffect(() => {
    let active = true;
    getMockExams(
      page,
      publicationFilter === 'all'
        ? undefined
        : publicationFilter === 'published',
    )
      .then((value) => {
        if (active) {
          setItems(value.items);
          setMore(value.has_more);
          setListError('');
        }
      })
      .catch((reason: unknown) => {
        if (active)
          setListError(
            reason instanceof Error
              ? reason.message
              : '一覧を読み込めませんでした。',
          );
      });
    return () => {
      active = false;
    };
  }, [page, reload, publicationFilter]);
  function change(value: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...value }));
    setDirty(true);
    setNotice('');
  }
  function configure(grade: ExamGrade, stage: ExamStage) {
    if (
      draft.sections.some((s) => s.items.some(Boolean)) &&
      !window.confirm(
        '級・試験区分を変えると問題と時間を初期設定に戻します。続けますか？',
      )
    )
      return;
    const sections = defaultSections(grade, stage);
    change({ grade, stage, sections, published: false });
    setPart(sections[0].key);
    setSelected(0);
  }
  const section =
    draft.sections.find((s) => s.key === part) ?? draft.sections[0];
  const activeIndex = Math.min(selected, section.items.length - 1);
  const chosen = section.items[activeIndex];
  const chosenQuestionId =
    chosen?.first_exam_question_id ?? chosen?.question_id;
  const chosenRecord = chosenQuestionId
    ? records.find((q) => q.question_id === chosenQuestionId)
    : undefined;
  const chosenFormat = chosen?.experience_format_id
    ? formats.find(
        (f) => f.experience_format_id === chosen.experience_format_id,
      )
    : undefined;
  function updateSection(value: Partial<ExamSection>) {
    change({
      sections: draft.sections.map((s) =>
        s.key === section.key ? { ...s, ...value } : s,
      ),
    });
  }
  function selectItem(item: ExamItem | null) {
    updateSection({
      items: section.items.map((value, index) =>
        index === activeIndex ? item : value,
      ),
    });
    setPicker(false);
    setError('');
  }
  function isUsed(item: ExamItem) {
    return draft.sections.some((s) =>
      s.items.some(
        (value, index) =>
          value &&
          !(s.key === section.key && index === activeIndex) &&
          overlaps(item, value),
      ),
    );
  }
  function resize(size: number) {
    if (!Number.isSafeInteger(size) || size < 1) return;
    if (
      size < section.items.length &&
      section.items.slice(size).some(Boolean) &&
      !window.confirm(
        '減らす問題番号の選択を外しますか？登録元の問題は削除しません。',
      )
    )
      return;
    updateSection({ items: resizeItems(section.items, size) });
    setSelected(Math.min(selected, size - 1));
  }
  function loadExam(item: MockExam) {
    const nextStep = 'settings';
    leave(() => {
      const sections = item.sections?.length
        ? item.sections.map((s) => ({
            ...s,
            items: s.items.length ? s.items : [null],
          }))
        : [
            {
              key: 'main' as const,
              time_limit_minutes: item.time_limit_minutes,
              items: item.question_ids.length
                ? item.question_ids.map((id) => ({
                    question_id: id,
                    experience_format_id: null,
                  }))
                : [null],
            },
          ];
      setEditing(item.mock_exam_id);
      setDraft({
        title: item.title,
        grade: item.grade,
        stage: item.exam_stage ?? '2',
        sections,
        published: item.is_published,
        mode: item.grading_mode ?? 'peer',
        updatedAt: item.updated_at,
      });
      setSavedSections(structuredClone(sections));
      setPart(sections[0].key);
      setSelected(0);
      setDirty(false);
      setPairDirty(false);
      setStep(nextStep);
      setError('');
      setNotice(`「${item.title}」の試験設定を開きました。`);
      requestAnimationFrame(() => {
        editorHeading.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
        editorHeading.current?.focus({ preventScroll: true });
      });
    });
  }
  async function save(advance = false) {
    if (working.current) return false;
    if (!draft.title.trim()) {
      setError('画面1で模擬試験の名前を入力してください。');
      setNotice('');
      setStep('settings');
      return false;
    }
    const issue = validateSections(draft.sections);
    if (issue && advance) {
      setError(issue);
      setNotice('');
      return false;
    }
    if (
      draft.sections.some(
        (s) =>
          !Number.isInteger(s.time_limit_minutes) ||
          s.time_limit_minutes < 1 ||
          s.time_limit_minutes > 480,
      )
    ) {
      setError('画面1の試験時間を1〜480分の整数で入力してください。');
      setNotice('');
      return false;
    }
    if (
      issue &&
      draft.published &&
      !window.confirm(
        '未選択の問題があるため、非公開にして保存します。続けますか？',
      )
    )
      return false;
    working.current = true;
    setBusy(true);
    setError('');
    try {
      const value = await saveMockExam(
        {
          title: draft.title.trim(),
          grade: draft.grade,
          exam_stage: draft.stage,
          sections: draft.sections,
          time_limit_minutes: draft.sections.reduce(
            (sum, s) => sum + s.time_limit_minutes,
            0,
          ),
          question_ids: [],
          reviewer_user_id: currentUser?.id ?? null,
          is_published: issue ? false : draft.published,
          grading_mode: draft.mode,
          expected_updated_at: draft.updatedAt,
        },
        editing,
      );
      setEditing(value.mock_exam_id);
      setDraft((current) => ({
        ...current,
        updatedAt: value.updated_at,
        published: value.is_published,
      }));
      setSavedSections(structuredClone(value.sections ?? draft.sections));
      setDirty(false);
      setReload((v) => v + 1);
      setNotice('保存しました。左の問題番号で保存状態を確認できます。');
      if (advance) {
        // 公開設定は画面1にまとめたので、問題を選び終えたら作成完了にする
        setStep('settings');
        setNotice(
          `「${draft.title.trim()}」の作成が完了しました。${value.is_published ? '学習者に公開しています。' : '非公開で保存しました。'}`,
        );
        requestAnimationFrame(() => {
          savedList.current?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          });
          savedList.current?.focus({ preventScroll: true });
        });
      }
      return true;
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : '保存できませんでした。入力は保持しています。',
      );
      setNotice('');
      return false;
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  const both = draft.grade === '1' && draft.stage === '1';
  return (
    <div className="home-page">
      <LearnerHeader
        activePage="admin"
        onAdminNavigate={() => leave(onAdmin)}
        onHome={() => leave(props.onHome)}
        onMyPage={() => leave(props.onMyPage)}
        onExit={() => leave(props.onExit)}
      />
      <main className="home-content mock-settings">
        <div className="home-preview-note">
          管理者メニュー ／ 模擬試験の設定
        </div>
        <div className="admin-title-row">
          <div>
            <p className="home-eyebrow">本番に向けて、学びを組み立てる。</p>
            <h1 data-page-title tabIndex={-1}>
              模擬試験の設定
            </h1>
          </div>
          <Button type="button" onClick={() => leave(onAdmin)}>
            ← 管理者メニューへ
          </Button>
        </div>
        <div className="mock-heading-row">
          <h2 ref={editorHeading} tabIndex={-1}>
            {editing ? `編集中：${draft.title}` : '新しい模擬試験'}
          </h2>
          {step === 'settings' ? (
            <Button
              type="button"
              disabled={busy}
              onClick={() =>
                leave(() => {
                  setDraft(empty());
                  setEditing(undefined);
                  setPart('main');
                  setSelected(0);
                  setSavedSections([]);
                  setDirty(false);
                  setPairDirty(false);
                  setError('');
                  setNotice('');
                })
              }
            >
              ＋ 新しい模擬試験
            </Button>
          ) : null}
        </div>
        <ol className="mock-steps" aria-label="作成の流れ">
          {[
            ['settings', '試験の設定（公開も）'],
            ['questions', '問題を選ぶ'],
          ].map(([key, label], index) => (
            <li key={key} aria-current={step === key ? 'step' : undefined}>
              {index + 1}. {label}
            </li>
          ))}
        </ol>
        <p>
          採点ペアは「お知らせ管理」で設定します。ここでは試験内容と公開状態を設定できます。
        </p>
        {error && <Message tone="error">{error}</Message>}
        {notice && <Message tone="info">{notice}</Message>}
        {!ready && (
          <Message tone="info">
            問題を読み込み中…
            <Button type="button" onClick={() => setReload((v) => v + 1)}>
              再読み込み
            </Button>
          </Message>
        )}
        {step === 'settings' && (
          <>
            <section className="quiz-card mock-basic">
              <h2>試験の種類と時間</h2>
              <div className="mock-field-grid">
                <Field as="div">
                  級
                  <Select
                    label="級"
                    disabled={busy}
                    value={draft.grade}
                    onValueChange={(value) =>
                      configure(value as ExamGrade, draft.stage)
                    }
                  >
                    <option value="1">1級</option>
                    <option value="2">2級</option>
                  </Select>
                </Field>
                <Field as="div">
                  試験区分
                  <Select
                    label="試験区分"
                    disabled={busy}
                    value={draft.stage}
                    onValueChange={(value) =>
                      configure(draft.grade, value as ExamStage)
                    }
                  >
                    <option value="1">1次試験</option>
                    <option value="2">2次試験</option>
                  </Select>
                </Field>
              </div>
              {both && (
                <fieldset className="mock-part-choice">
                  <legend>作成する部</legend>
                  {(['morning', 'afternoon'] as const).map((key) => (
                    <label key={key}>
                      <Input
                        type="checkbox"
                        disabled={
                          busy ||
                          (draft.sections.length === 1 && section.key === key)
                        }
                        checked={draft.sections.some((s) => s.key === key)}
                        onChange={(e) => {
                          if (
                            !e.target.checked &&
                            draft.sections
                              .find((s) => s.key === key)
                              ?.items.some(Boolean) &&
                            !window.confirm('この部の問題選択を外しますか？')
                          )
                            return;
                          const sections = e.target.checked
                            ? [
                                ...draft.sections,
                                defaultSections('1', '1').find(
                                  (s) => s.key === key,
                                )!,
                              ].sort((a) => (a.key === 'morning' ? -1 : 1))
                            : draft.sections.filter((s) => s.key !== key);
                          change({ sections });
                          setPart(sections[0].key);
                          setSelected(0);
                        }}
                      />
                      {sectionLabel(key)}
                    </label>
                  ))}
                </fieldset>
              )}
              <div className="mock-field-grid">
                {draft.sections.map((s) => (
                  <label key={s.key}>
                    {sectionLabel(s.key)}の時間（分）
                    <Input
                      type="number"
                      min={1}
                      max={480}
                      value={s.time_limit_minutes || ''}
                      disabled={busy}
                      onChange={(e) =>
                        change({
                          sections: draft.sections.map((row) =>
                            row.key === s.key
                              ? {
                                  ...row,
                                  time_limit_minutes: Number(e.target.value),
                                }
                              : row,
                          ),
                        })
                      }
                    />
                    <small>
                      {Math.floor(s.time_limit_minutes / 60)}時間
                      {s.time_limit_minutes % 60}分
                    </small>
                  </label>
                ))}
              </div>
              <label>
                模擬試験の名前
                <Input
                  required
                  maxLength={100}
                  value={draft.title}
                  disabled={busy}
                  placeholder="例：令和8年度 第1回 模擬試験"
                  onChange={(e) => change({ title: e.target.value })}
                />
              </label>
              <label className="mock-publish-check">
                <input
                  type="checkbox"
                  checked={draft.published}
                  disabled={busy}
                  onChange={(e) => change({ published: e.target.checked })}
                />
                学習者に公開する（未選択の問題があるときは非公開で保存します）
              </label>
              <div className="mock-actions">
                <Button
                  type="button"
                  disabled={busy || !ready}
                  onClick={() => void save()}
                >
                  保存
                </Button>
                <Button
                  variant="primary"
                  className="mock-primary"
                  type="button"
                  disabled={!ready || busy}
                  onClick={() => {
                    if (!draft.title.trim()) {
                      setError('模擬試験の名前を入力してください。');
                      setNotice('');
                      return;
                    }
                    if (
                      draft.sections.some(
                        (s) =>
                          !Number.isInteger(s.time_limit_minutes) ||
                          s.time_limit_minutes < 1 ||
                          s.time_limit_minutes > 480,
                      )
                    ) {
                      setError('試験時間を1〜480分の整数で入力してください。');
                      setNotice('');
                      return;
                    }
                    setError('');
                    setNotice('');
                    setStep('questions');
                  }}
                >
                  次へ：問題を選ぶ
                </Button>
              </div>
            </section>
            <section
              className="quiz-card mock-saved-list"
              ref={savedList}
              tabIndex={-1}
            >
              <div className="mock-heading-row">
                <h2>保存した模擬試験</h2>
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => setReload((v) => v + 1)}
                >
                  再読み込み
                </Button>
              </div>
              <Field as="div">
                公開状態
                <Select
                  label="公開状態"
                  value={publicationFilter}
                  onValueChange={(value) => {
                    setPublicationFilter(value);
                    setPage(1);
                  }}
                >
                  <option value="all">すべて（公開中・非公開）</option>
                  <option value="published">公開中</option>
                  <option value="unpublished">非公開</option>
                </Select>
              </Field>
              {listError && <Message tone="error">{listError}</Message>}
              {items.map((item) => (
                <article className="mock-picker-row" key={item.mock_exam_id}>
                  <div>
                    <h3>{item.title}</h3>
                    <p>
                      {item.grade}級{item.exam_stage ?? '2'}次 ／{' '}
                      <span
                        className={`mock-publication-badge ${item.is_published ? 'is-published' : 'is-unpublished'}`}
                      >
                        {item.is_published ? '公開中' : '非公開'}
                      </span>{' '}
                      ／{' '}
                      {item.grading_mode === 'individual'
                        ? '個人学習'
                        : 'ペア採点'}
                    </p>
                  </div>
                  <div className="mock-row-actions">
                    <PermanentDeleteButton
                      kind="mock-exams"
                      recordId={item.mock_exam_id}
                      disabled={busy || dirty || pairDirty}
                      onDeleted={() => {
                        if (editing === item.mock_exam_id) {
                          setDraft(empty());
                          setEditing(undefined);
                          setPart('main');
                          setSelected(0);
                          setSavedSections([]);
                          setDirty(false);
                          setPairDirty(false);
                        }
                        setItems((current) =>
                          current.filter(
                            (row) => row.mock_exam_id !== item.mock_exam_id,
                          ),
                        );
                        if (items.length === 1 && page > 1)
                          setPage((value) => value - 1);
                        setReload((value) => value + 1);
                        setNotice('模擬試験を完全削除しました。');
                      }}
                    />
                    <Button
                      type="button"
                      disabled={busy}
                      onClick={() => loadExam(item)}
                    >
                      設定を開く
                    </Button>
                    <Button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        if (working.current) return;
                        if (dirty || pairDirty) {
                          setError(
                            '編集中の変更を保存してから公開設定を変更してください。',
                          );
                          setNotice('');
                          return;
                        }
                        working.current = true;
                        setBusy(true);
                        setError('');
                        try {
                          const value = await setMockPublication(
                            item.mock_exam_id,
                            !item.is_published,
                            item.updated_at,
                          );
                          if (editing === item.mock_exam_id)
                            setDraft((current) => ({
                              ...current,
                              updatedAt: value.updated_at,
                              published: value.is_published,
                            }));
                          setReload((v) => v + 1);
                        } catch (reason) {
                          setError(
                            reason instanceof Error
                              ? reason.message
                              : '公開設定を変更できませんでした。',
                          );
                          setNotice('');
                        } finally {
                          working.current = false;
                          setBusy(false);
                        }
                      }}
                    >
                      {item.is_published ? '非公開にする' : '公開する'}
                    </Button>
                  </div>
                </article>
              ))}
              {!items.length && ready && !listError && (
                <EmptyState>該当する模擬試験はありません。</EmptyState>
              )}
              <div className="mock-heading-row">
                <Button
                  type="button"
                  disabled={page === 1 || busy}
                  onClick={() => setPage((v) => v - 1)}
                >
                  前へ
                </Button>
                <span>{page}ページ</span>
                <Button
                  type="button"
                  disabled={!more || busy}
                  onClick={() => setPage((v) => v + 1)}
                >
                  次へ
                </Button>
              </div>
            </section>
          </>
        )}
        {step === 'questions' && (
          <>
            <div className="mock-heading-row">
              <h2>
                {draft.title} ／ {draft.grade}級{draft.stage}次
              </h2>
              <Button
                type="button"
                disabled={busy}
                onClick={() => {
                  setStep('settings');
                  setError('');
                }}
              >
                試験の設定に戻る
              </Button>
            </div>
            {both && (
              <div className="mock-section-tabs">
                {draft.sections.map((s) => (
                  <Button
                    type="button"
                    key={s.key}
                    aria-pressed={section.key === s.key}
                    onClick={() => {
                      setPart(s.key);
                      setSelected(0);
                    }}
                  >
                    {sectionLabel(s.key)}
                  </Button>
                ))}
              </div>
            )}
            <MockExamRandomFill
              key={`${draft.grade}-${draft.stage}`}
              grade={draft.grade}
              stage={draft.stage}
              fields={fields}
              disabled={busy || !ready}
              onFill={(candidates, mode) => {
                const result = randomFill({
                  sections: draft.sections,
                  sectionKey: section.key,
                  stage: draft.stage,
                  candidates,
                  mode,
                });
                remember(draft.stage, candidates);
                change({ sections: result.sections });
                setError('');
                return result.shortage
                  ? `${result.filled}問を選びました。条件に合う問題が${result.shortage}問足りません。`
                  : `${result.filled}問を選びました。内容を確かめて保存してください。`;
              }}
            />
            <div className="mock-workspace">
              <aside className="quiz-card mock-slots">
                <h3>{sectionLabel(section.key)}の問題</h3>
                <label>
                  問題数
                  <Input
                    type="number"
                    min={1}
                    value={section.items.length}
                    disabled={busy}
                    onChange={(e) => resize(Number(e.target.value))}
                  />
                </label>
                <div className="mock-count-actions">
                  <Button
                    type="button"
                    disabled={busy || section.items.length === 1}
                    onClick={() => resize(section.items.length - 1)}
                  >
                    − 減らす
                  </Button>
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={() => resize(section.items.length + 1)}
                  >
                    ＋ 増やす
                  </Button>
                </div>
                <nav aria-label="出題番号">
                  {section.items.map((item, index) => {
                    const saved = savedSections.find(
                      (s) => s.key === section.key,
                    )?.items[index];
                    const status = item
                      ? slotKey(item) === slotKey(saved)
                        ? '保存済み'
                        : '未保存'
                      : '未選択';
                    return (
                      <Button
                        type="button"
                        key={index}
                        aria-current={
                          index === activeIndex ? 'true' : undefined
                        }
                        onClick={() => setSelected(index)}
                      >
                        問題{index + 1}
                        <small>{status}</small>
                      </Button>
                    );
                  })}
                </nav>
              </aside>
              <section className="quiz-card mock-question-panel">
                <div className="mock-heading-row">
                  <h3>問題{activeIndex + 1}</h3>
                  <Button
                    variant="primary"
                    className="mock-primary"
                    type="button"
                    disabled={busy || !ready}
                    onClick={() => setPicker(true)}
                  >
                    問題を選ぶ
                  </Button>
                  <Button
                    variant="primary"
                    className="mock-primary"
                    type="button"
                    disabled={busy || !ready}
                    onClick={() => void save()}
                  >
                    {busy ? '保存中…' : '保存'}
                  </Button>
                </div>
                {chosenRecord ? (
                  <>
                    <div className="mock-heading-row">
                      <h4>
                        {sourceTitle(chosenRecord)}
                        {chosen?.sub_question_number != null
                          ? `・小問${chosen.sub_question_number}`
                          : '・大問全体'}
                      </h4>
                      <div className="mock-row-actions">
                        <Button
                          type="button"
                          onClick={() =>
                            setPreview(
                              candidateFromRecord(
                                scopedRecord(
                                  chosenRecord,
                                  chosen?.sub_question_number ?? null,
                                ),
                              ),
                            )
                          }
                        >
                          プレビュー
                        </Button>
                        <Button
                          type="button"
                          disabled={busy}
                          onClick={() => selectItem(null)}
                        >
                          選択を外す
                        </Button>
                      </div>
                    </div>
                    <MockExamQuestionDetails
                      record={chosenRecord}
                      subNumber={chosen?.sub_question_number ?? null}
                    />
                  </>
                ) : chosenFormat ? (
                  <>
                    <h4>{chosenFormat.title}</h4>
                    <ExperiencePaper
                      document={chosenFormat.document}
                      sections={chosenFormat.sections}
                      renderSection={(row, index) => (
                        <label key={index}>
                          {row.label}
                          <small>{row.hint}</small>
                          <AutoTextarea
                            readOnly
                            value=""
                            placeholder="学習者の記入欄"
                          />
                        </label>
                      )}
                    />
                    <Button
                      type="button"
                      disabled={busy}
                      onClick={() => selectItem(null)}
                    >
                      選択を外す
                    </Button>
                  </>
                ) : chosen ? (
                  <Message tone="error">
                    選択した問題が取得できません。「問題を選ぶ」から選び直してください。
                  </Message>
                ) : (
                  <p>
                    上の「問題を選ぶ」ボタンから、問題または小問を選択してください。
                  </p>
                )}
              </section>
            </div>
            <div className="mock-actions">
              {section.items.some(Boolean) && (
                <Button
                  variant="primary"
                  className="mock-primary"
                  type="button"
                  disabled={busy || !ready}
                  onClick={() => void save()}
                >
                  {busy ? '保存中…' : '保存'}
                </Button>
              )}
              <Button
                variant="primary"
                className="mock-primary"
                type="button"
                disabled={busy || !ready}
                onClick={() => {
                  // 未選択の問題があるときは save がエラーを出して止める
                  void save(true);
                }}
              >
                保存して作成を終える
              </Button>
            </div>
          </>
        )}
        {picker && (
          <MockExamQuestionPicker
            formats={formats}
            fields={fields}
            subfields={subfields}
            grade={draft.grade}
            stage={draft.stage}
            isUsed={isUsed}
            onSelect={(item, record) => {
              if (record) remember(draft.stage, [record]);
              selectItem(item);
            }}
            onClose={() => setPicker(false)}
            cache={questionCache}
          />
        )}
        {preview && (
          <ImportQuestionPreview
            candidate={preview}
            gallery={[]}
            onClose={() => setPreview(null)}
          />
        )}
      </main>
    </div>
  );
}
