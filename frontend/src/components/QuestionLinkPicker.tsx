import QuestionPicker from './QuestionPicker';
import MockExamQuestionDetails from '../pages/admin/MockExamQuestionDetails';
import {
  Button,
  ClassificationPicker as ClassificationFilter,
  FilterSelect,
  Input,
} from './ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  appendAnnouncementQuestions,
  appendAnnouncementMocks,
} from './announcementSelection';
import {
  getImportClassifications,
  type WorkspaceRecord,
} from '../api/importWorkspace';
import { getMockExams, type MockExam } from '../api/mockExams';
import {
  ALL,
  classificationConditions,
  explanationValue,
  filterValue,
  firstPeriods,
  getQuestionsByIds,
  getRecordYears,
  type RecordYears,
} from '../api/questionSearch';
import {
  useQuestionSearch,
  type QuestionCache,
} from '../hooks/useQuestionSearch';
import { sourceTitle } from '../pages/admin/mockExamSources';

import type { ClassificationValue } from './classificationFilterModel';
import type { AnnouncementQuestionSelection } from '../api/announcements';
import { groupFilterYears } from './filterOptions';
import '../styles/mock-exam-settings.css';

const recordKey = (row: WorkspaceRecord) =>
  `${row.exam_type ?? 'second'}:${row.question_id}`;

export default function QuestionLinkPicker({
  selected,
  onChange,
  questionSelections = [],
  onQuestionSelectionsChange,
  firstExamSelected = [],
  onFirstExamChange,
  mockExamIds = [],
  onMockChange,
  disabled = false,
}: {
  selected: number[];
  onChange: (ids: number[]) => void;
  questionSelections?: AnnouncementQuestionSelection[];
  onQuestionSelectionsChange?: (
    selections: AnnouncementQuestionSelection[],
  ) => void;
  firstExamSelected?: number[];
  onFirstExamChange?: (ids: number[]) => void;
  mockExamIds?: number[];
  onMockChange?: (ids: number[]) => void;
  disabled?: boolean;
}) {
  // 全問題は読まず、選択済みの問題と条件で読んだ問題だけを覚えておく
  const [records, setRecords] = useState<WorkspaceRecord[]>([]);
  const [allYears, setAllYears] = useState<RecordYears | null>(null);
  const [exams, setExams] = useState<MockExam[]>([]);
  const [fields, setFields] = useState<{ id: number; name: string }[]>([]);
  const [subfields, setSubfields] = useState<
    { id: number; field_id: number; name: string }[]
  >([]);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [reload, setReload] = useState(0);
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [source, setSource] = useState('question');
  const [search, setSearch] = useState('');
  // '' は「ーーー」（選択なし）、ALL は「すべての〇〇」
  const [grade, setGrade] = useState('');
  const [stage, setStage] = useState('');
  const [period, setPeriod] = useState('');
  const [year, setYear] = useState('');
  const [classification, setClassification] = useState<ClassificationValue>({
    field: '',
    subfield: '',
  });
  const [explanation, setExplanation] = useState('');
  const [focused, setFocused] = useState<string | number | null>(null);
  const [page, setPage] = useState(1);
  // 読み込んだ問題は、この画面を離れるまで条件ごとに覚えておく
  const [questionCache] = useState<QuestionCache>(() => new Map());
  // 「すべての〇〇」は絞り込まない
  const gradeFilter = filterValue(grade);
  const stageFilter = filterValue(stage);

  function remember(rows: WorkspaceRecord[]) {
    if (!rows.length) return;
    setRecords((current) => [
      ...current.filter(
        (row) => !rows.some((value) => recordKey(value) === recordKey(row)),
      ),
      ...rows,
    ]);
  }

  // 条件を1つ以上選んでから読む（「すべての〇〇」も選んだことになる）
  const hasCondition = Boolean(
    search.trim() ||
    grade ||
    stage ||
    (stageFilter === '1' && period) ||
    year ||
    classification.field ||
    classification.subfield ||
    explanation,
  );
  const queryStage =
    stageFilter === '1' || stageFilter === '2' ? stageFilter : 'all';
  const found = useQuestionSearch(
    source === 'question' && hasCondition
      ? {
          stage: queryStage,
          grade: gradeFilter,
          year: filterValue(year),
          ...classificationConditions(classification),
          explanation: explanationValue(explanation),
          keyword: search,
          ...(queryStage === '1'
            ? { period: filterValue(period) }
            : { questionTypes: ['fill_in', 'short_answer'] }),
        }
      : null,
    questionCache,
  );

  const missingSecondKey = selected
    .filter(
      (id) =>
        !records.some(
          (row) => row.exam_type !== 'first' && row.question_id === id,
        ),
    )
    .sort((a, b) => a - b)
    .join(',');
  useEffect(() => {
    if (!missingSecondKey) return;
    let active = true;
    getQuestionsByIds('2', missingSecondKey.split(',').map(Number))
      .then((rows) => {
        if (active) remember(rows);
      })
      .catch(() => {
        if (active) setError('選択済みの問題を読み込めませんでした。');
      });
    return () => {
      active = false;
    };
  }, [missingSecondKey]);

  const missingFirstKey = firstExamSelected
    .filter(
      (id) =>
        !records.some(
          (row) => row.exam_type === 'first' && row.question_id === id,
        ),
    )
    .sort((a, b) => a - b)
    .join(',');
  useEffect(() => {
    if (!missingFirstKey) return;
    let active = true;
    getQuestionsByIds('1', missingFirstKey.split(',').map(Number))
      .then((rows) => {
        if (active) remember(rows);
      })
      .catch(() => {
        if (active) setError('選択済みの問題を読み込めませんでした。');
      });
    return () => {
      active = false;
    };
  }, [missingFirstKey]);

  useEffect(() => {
    let active = true;
    async function load() {
      const all: MockExam[] = [];
      for (let page = 1; ; page++) {
        const data = await getMockExams(page);
        all.push(...data.items);
        if (!data.has_more) break;
      }
      return all;
    }
    Promise.all([getRecordYears(), getImportClassifications(), load()])
      .then(([recordYears, classification, mocks]) => {
        if (active) {
          setAllYears(recordYears);
          setFields(classification.fields);
          setSubfields(classification.subfields);
          setExams(mocks);
          setReady(true);
          setError('');
        }
      })
      .catch(() => {
        if (active) setError('問題・模擬試験を読み込めませんでした。');
      });
    return () => {
      active = false;
    };
  }, [reload]);

  const years = useMemo(() => {
    if (!allYears) return [];
    const grades: ('1' | '2')[] =
      gradeFilter === '1' || gradeFilter === '2' ? [gradeFilter] : ['1', '2'];
    const list: number[] = [];
    if (!stageFilter || stageFilter === '2') {
      for (const g of grades) list.push(...(allYears.second[g] ?? []));
    }
    if (!stageFilter || stageFilter === '1') {
      for (const g of grades) list.push(...(allYears.first[g] ?? []));
    }
    return [...new Set(list)].sort((a, b) => b - a);
  }, [allYears, stageFilter, gradeFilter]);
  // 1次の区分は、1級は A・B、2級は 前期・後期（級が決まっていないときは両方）
  const periods = gradeFilter
    ? firstPeriods(gradeFilter)
    : [...firstPeriods('1'), ...firstPeriods('2')];

  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);

  function chooseQuestions(candidates: WorkspaceRecord[]) {
    try {
      if (!candidates.length) return;
      const isFirst = candidates[0].exam_type === 'first' || stage === '1';
      if (candidates.some((row) => (row.exam_type === 'first') !== isFirst))
        throw new Error(
          '1次・2次はいずれか一方を選択してください。試験区分で絞り込めます。',
        );
      if (isFirst) {
        const ids = appendAnnouncementQuestions(firstExamSelected, candidates, [
          ...records.filter((row) => row.exam_type === 'first'),
          ...candidates,
        ]);
        remember(candidates);
        onChange([]);
        onMockChange?.([]);
        onFirstExamChange?.(ids);
      } else {
        const ids = appendAnnouncementQuestions(selected, candidates, [
          ...records.filter((row) => row.exam_type !== 'first'),
          ...candidates,
        ]);
        remember(candidates);
        onFirstExamChange?.([]);
        onMockChange?.([]);
        onChange(ids);
        onQuestionSelectionsChange?.(
          questionSelections.filter(
            (selection) =>
              !candidates.some(
                (row) => row.question_id === selection.question_id,
              ),
          ),
        );
      }
      setError('');
      return true;
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : '問題の選択を確認してください。',
      );
      return false;
    }
  }

  function toggleQuestion(question: WorkspaceRecord) {
    const isFirst = question.exam_type === 'first' || stage === '1';
    if (isFirst) {
      if (firstExamSelected.includes(question.question_id)) {
        onFirstExamChange?.(
          firstExamSelected.filter((id) => id !== question.question_id),
        );
        setError('');
      } else {
        chooseQuestions([question]);
      }
    } else {
      if (selected.includes(question.question_id)) {
        onChange(selected.filter((id) => id !== question.question_id));
        setError('');
      } else {
        chooseQuestions([question]);
      }
    }
  }

  function toggleSubQuestion(question: WorkspaceRecord, subId: number) {
    const parentSelected = selected.includes(question.question_id);
    const selection = questionSelections.find(
      (s) => s.question_id === question.question_id,
    );
    const current =
      selection?.sub_question_ids ??
      (parentSelected
        ? (question.sub_questions ?? []).flatMap((s) =>
            s.sub_question_id ? [s.sub_question_id] : [],
          )
        : []);
    const next = current.includes(subId)
      ? current.filter((id) => id !== subId)
      : [...current, subId];
    if (!parentSelected && !chooseQuestions([question])) return;
    if (!next.length)
      onChange(selected.filter((id) => id !== question.question_id));
    onQuestionSelectionsChange?.([
      ...questionSelections.filter(
        (s) => s.question_id !== question.question_id,
      ),
      ...(next.length
        ? [{ question_id: question.question_id, sub_question_ids: next }]
        : []),
    ]);
  }

  function chooseMocks(candidates: MockExam[]) {
    try {
      const ids = appendAnnouncementMocks(mockExamIds, candidates, exams);
      onChange([]);
      onFirstExamChange?.([]);
      onMockChange?.(ids);
      setError('');
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : '模擬試験を確認してください。',
      );
    }
  }

  function toggleMock(exam: MockExam) {
    if (mockExamIds.includes(exam.mock_exam_id))
      onMockChange?.(mockExamIds.filter((id) => id !== exam.mock_exam_id));
    else chooseMocks([exam]);
  }

  function reset() {
    setFocused(null);
    setPage(1);
  }

  const choices = found.records;
  const mocks = exams.filter(
    (exam) =>
      (!gradeFilter || exam.grade === gradeFilter) &&
      (!stageFilter || (exam.exam_stage ?? '2') === stageFilter) &&
      `${exam.title} ${exam.grade}級`.includes(search),
  );
  const question = choices.find((q) => recordKey(q) === focused);
  const mock = mocks.find((exam) => exam.mock_exam_id === focused);

  const isQuestionSelected = (q: WorkspaceRecord) =>
    q.exam_type === 'first' || stage === '1'
      ? firstExamSelected.includes(q.question_id)
      : selected.includes(q.question_id);

  return (
    <fieldset disabled={disabled} className="notice-question-picker">
      <legend>リンクする問題・模擬試験（任意）</legend>
      <p>
        通常の問題（1次・2次）も模擬試験も、1件ずつ・一括のどちらでも選べます。通常問題と模擬試験はいずれか一方を指定してください。
      </p>
      <Button type="button" onClick={() => setOpen(true)}>
        問題を選ぶ
      </Button>
      {(selected.length > 0 ||
        firstExamSelected.length > 0 ||
        mockExamIds.length > 0) && (
        <>
          <Button
            type="button"
            onClick={() => {
              onChange([]);
              onFirstExamChange?.([]);
              onMockChange?.([]);
            }}
          >
            選択をクリア
          </Button>
          {mockExamIds.length > 0 ? (
            <div>
              <p>{mockExamIds.length}件の模擬試験を選択中</p>
              {mockExamIds.map((id) => (
                <p key={id}>
                  {exams.find((exam) => exam.mock_exam_id === id)?.title ??
                    `模擬試験ID ${id}`}
                  <Button
                    type="button"
                    onClick={() =>
                      onMockChange?.(
                        mockExamIds.filter((value) => value !== id),
                      )
                    }
                  >
                    選択を外す
                  </Button>
                </p>
              ))}
            </div>
          ) : firstExamSelected.length > 0 ? (
            <p>{firstExamSelected.length}問（1次試験）を選択中</p>
          ) : (
            <p>
              {selected.length}大問（2次試験）を選択中
              {questionSelections.length > 0 &&
                `・${questionSelections.reduce((n, s) => n + s.sub_question_ids.length, 0)}小問を指定`}
            </p>
          )}
          {firstExamSelected.map((id) => (
            <p key={`first-${id}`}>
              {records.find(
                (q) => q.exam_type === 'first' && q.question_id === id,
              )
                ? sourceTitle(
                    records.find(
                      (q) => q.exam_type === 'first' && q.question_id === id,
                    )!,
                  )
                : `1次問題ID ${id}`}
            </p>
          ))}
          {selected.map((id) => (
            <p key={`second-${id}`}>
              {records.find(
                (q) => q.exam_type !== 'first' && q.question_id === id,
              )
                ? sourceTitle(
                    records.find(
                      (q) => q.exam_type !== 'first' && q.question_id === id,
                    )!,
                  )
                : `2次問題ID ${id}`}
              {questionSelections.find((s) => s.question_id === id) && (
                <span>
                  （指定小問：
                  {questionSelections
                    .find((s) => s.question_id === id)!
                    .sub_question_ids.map((subId) => {
                      const sub = records
                        .find(
                          (q) =>
                            q.exam_type !== 'first' && q.question_id === id,
                        )
                        ?.sub_questions?.find(
                          (sub) => sub.sub_question_id === subId,
                        );
                      return sub ? `小問${sub.number}` : `小問ID ${subId}`;
                    })
                    .join('、')}
                  ）
                </span>
              )}
            </p>
          ))}
        </>
      )}
      {open && (
        <QuestionPicker
          ref={dialog}
          className="mock-settings notice-link-dialog"
          titleId="notice-link-picker-title"
          onClose={() => setOpen(false)}
          onDismiss={() => dialog.current?.close()}
          onKeyDown={(event) => {
            if (
              event.key === 'Enter' &&
              event.target instanceof HTMLInputElement &&
              (event.target.type === 'text' || event.target.type === 'search')
            )
              event.preventDefault();
          }}
          searchLabel="問題文・模擬試験名で検索"
          search={search}
          onSearchChange={(value) => {
            setSearch(value);
            reset();
          }}
          filters={
            <>
              <FilterSelect
                label="選ぶもの"
                value={source}
                onChange={(next) => {
                  setSource(next);
                  reset();
                }}
                options={[
                  { value: 'question', label: '通常の問題' },
                  { value: 'mock', label: '模擬試験' },
                ]}
              />
              <FilterSelect
                label="級"
                value={grade}
                onChange={(value) => {
                  const next = filterValue(value);
                  setGrade(value);
                  // 選んでいた区分がその級にないときは選択なしに戻す
                  if (
                    next &&
                    filterValue(period) &&
                    !firstPeriods(next).includes(period)
                  )
                    setPeriod('');
                  reset();
                }}
                options={[
                  { value: '', label: 'ーーー' },
                  { value: ALL, label: 'すべての級' },
                  { value: '1', label: '1級' },
                  { value: '2', label: '2級' },
                ]}
              />
              <FilterSelect
                label="試験区分"
                value={stage}
                onChange={(next) => {
                  setStage(next);
                  // 区分は1次だけにあるので、1次以外にしたら選択なしに戻す
                  if (next !== '1') setPeriod('');
                  reset();
                }}
                options={[
                  { value: '', label: 'ーーー' },
                  { value: ALL, label: '1次・2次すべて' },
                  { value: '1', label: '1次' },
                  { value: '2', label: '2次' },
                ]}
              />
              {source === 'question' && (
                <FilterSelect
                  label="区分"
                  value={period}
                  disabled={stageFilter !== '1'}
                  disabledReason="試験区分で「1次」を選ぶと選べます"
                  onChange={(next) => {
                    setPeriod(next);
                    reset();
                  }}
                  options={[
                    { value: '', label: 'ーーー' },
                    { value: ALL, label: 'すべての区分' },
                    ...periods.map((value) => ({ value, label: value })),
                  ]}
                />
              )}
              {source === 'question' && (
                <>
                  <FilterSelect
                    label="年度"
                    value={year}
                    onChange={(next) => {
                      setYear(next);
                      reset();
                    }}
                    options={[
                      { value: '', label: 'ーーー' },
                      { value: ALL, label: 'すべての年度' },
                    ]}
                    groups={groupFilterYears(years)}
                    searchLabel="年度・西暦で検索"
                  />
                  <ClassificationFilter
                    fields={fields}
                    subfields={subfields}
                    value={classification}
                    onChange={(next) => {
                      setClassification(next);
                      reset();
                    }}
                  />
                  <FilterSelect
                    label="解説"
                    value={explanation}
                    onChange={(next) => {
                      setExplanation(next);
                      reset();
                    }}
                    options={[
                      { value: '', label: 'ーーー' },
                      { value: ALL, label: 'すべて' },
                      { value: 'yes', label: '解説あり' },
                      { value: 'no', label: '解説なし' },
                    ]}
                  />
                </>
              )}
            </>
          }
          result={
            source === 'mock'
              ? { count: mocks.length }
              : {
                  count: choices.length,
                  hasCondition,
                  ...found,
                  hint: '級・試験区分・年度などのどれかを選ぶか、問題文で検索すると、該当する問題を読み込みます。全件を見るときは「すべての〇〇」を選んでください。',
                }
          }
          status={
            <>
              {error && (
                <p role="alert">
                  {error}
                  <Button type="button" onClick={() => setReload((v) => v + 1)}>
                    再読み込み
                  </Button>
                </p>
              )}
              {!ready && <p role="status">読み込み中…</p>}
            </>
          }
          actions={
            <>
              {source === 'question' && (
                <div className="mock-heading-row">
                  <span>
                    選択中：
                    {firstExamSelected.length > 0
                      ? `${firstExamSelected.length}問（1次）`
                      : `${selected.length}大問（2次）`}
                  </span>
                  <Button
                    type="button"
                    disabled={!choices.length || !ready}
                    onClick={() => chooseQuestions(choices)}
                  >
                    絞り込み結果を一括選択（{choices.length}件）
                  </Button>
                  <Button
                    type="button"
                    disabled={!selected.length && !firstExamSelected.length}
                    onClick={() => {
                      onChange([]);
                      onFirstExamChange?.([]);
                    }}
                  >
                    選択をすべて外す
                  </Button>
                </div>
              )}
              {source === 'mock' && (
                <div className="mock-heading-row">
                  <span>選択中：{mockExamIds.length}件</span>
                  <Button
                    type="button"
                    disabled={
                      !mocks.some((exam) => exam.is_published) || !ready
                    }
                    onClick={() =>
                      chooseMocks(mocks.filter((exam) => exam.is_published))
                    }
                  >
                    絞り込み結果の公開中を一括選択（
                    {mocks.filter((exam) => exam.is_published).length}件）
                  </Button>
                  <Button
                    type="button"
                    disabled={!mockExamIds.length}
                    onClick={() => onMockChange?.([])}
                  >
                    選択をすべて外す
                  </Button>
                </div>
              )}
            </>
          }
          page={page}
          onPageChange={setPage}
          rows={
            <>
              {source === 'mock'
                ? mocks.slice((page - 1) * 20, page * 20).map((exam) => (
                    <div
                      className="mock-window-result-row"
                      key={exam.mock_exam_id}
                    >
                      <Input
                        type="checkbox"
                        disabled={!exam.is_published}
                        aria-label={`模擬試験${exam.title}を選択`}
                        checked={mockExamIds.includes(exam.mock_exam_id)}
                        onChange={() => toggleMock(exam)}
                      />
                      <Button
                        className="mock-window-result"
                        type="button"
                        aria-pressed={focused === exam.mock_exam_id}
                        onClick={() => setFocused(exam.mock_exam_id)}
                      >
                        <strong>
                          {exam.title}
                          {mockExamIds.includes(exam.mock_exam_id)
                            ? '（選択済み）'
                            : ''}
                        </strong>
                        <span>
                          {exam.grade}級{exam.exam_stage ?? '2'}次 ／{' '}
                          {exam.grading_mode === 'individual'
                            ? '個人学習'
                            : 'ペア採点'}{' '}
                          ／ {exam.is_published ? '公開中' : '非公開'}
                        </span>
                      </Button>
                    </div>
                  ))
                : choices.slice((page - 1) * 20, page * 20).map((q) => (
                    <div className="mock-window-result-row" key={recordKey(q)}>
                      <Input
                        type="checkbox"
                        aria-label={`${sourceTitle(q)}を選択`}
                        checked={isQuestionSelected(q)}
                        onChange={() => toggleQuestion(q)}
                      />
                      <Button
                        className="mock-window-result"
                        type="button"
                        aria-pressed={focused === recordKey(q)}
                        onClick={() => setFocused(recordKey(q))}
                      >
                        <strong>
                          {sourceTitle(q)}
                          {isQuestionSelected(q) ? '（選択済み）' : ''}
                        </strong>
                        <span>{q.text.slice(0, 120)}</span>
                      </Button>
                    </div>
                  ))}
            </>
          }
          preview={
            <>
              {source === 'mock' && mock ? (
                <>
                  <h3>{mock.title}</h3>
                  <p>
                    {mock.grade}級{mock.exam_stage ?? '2'}次 ／{' '}
                    {mock.time_limit_minutes}分
                  </p>
                  <ul>
                    {mock.sections?.map((part) => (
                      <li key={part.key}>
                        {part.key === 'morning'
                          ? '午前の部'
                          : part.key === 'afternoon'
                            ? '午後の部'
                            : '試験'}
                        ：{part.time_limit_minutes}分・
                        {part.items.filter(Boolean).length}問
                      </li>
                    ))}
                  </ul>
                  <Button
                    variant="primary"
                    className="mock-primary"
                    type="button"
                    disabled={!mock.is_published}
                    onClick={() => toggleMock(mock)}
                  >
                    {mockExamIds.includes(mock.mock_exam_id)
                      ? '選択を外す'
                      : 'この模擬試験を選ぶ'}
                  </Button>
                  {!mock.is_published && (
                    <p>公開してからお知らせにリンクできます。</p>
                  )}
                </>
              ) : source === 'question' && question ? (
                <>
                  <div className="mock-heading-row">
                    <h3>{sourceTitle(question)}</h3>
                    <Button
                      variant="primary"
                      className="mock-primary"
                      type="button"
                      onClick={() => toggleQuestion(question)}
                    >
                      {isQuestionSelected(question)
                        ? '選択を外す'
                        : 'この問題を選ぶ'}
                    </Button>
                  </div>
                  <MockExamQuestionDetails record={question} subNumber={null} />
                  {question.exam_type !== 'first' &&
                    onQuestionSelectionsChange &&
                    (question.sub_questions ?? []).map((sub) =>
                      sub.sub_question_id ? (
                        <label key={sub.sub_question_id}>
                          <Input
                            type="checkbox"
                            checked={
                              selected.includes(question.question_id) &&
                              (questionSelections
                                .find(
                                  (s) => s.question_id === question.question_id,
                                )
                                ?.sub_question_ids.includes(
                                  sub.sub_question_id!,
                                ) ??
                                true)
                            }
                            onChange={() =>
                              toggleSubQuestion(question, sub.sub_question_id!)
                            }
                          />
                          小問{sub.number}を配信に含める
                        </label>
                      ) : null,
                    )}
                </>
              ) : (
                <p>左側の問題・模擬試験を選ぶと、ここに内容を表示します。</p>
              )}
            </>
          }
          footer={
            <div className="mock-actions">
              <Button
                variant="primary"
                className="mock-primary"
                type="button"
                onClick={() => dialog.current?.close()}
              >
                選択を確定する
              </Button>
            </div>
          }
        />
      )}
    </fieldset>
  );
}
