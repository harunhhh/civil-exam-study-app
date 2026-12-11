import QuestionPicker from '../../components/QuestionPicker';
import {
  Button,
  ClassificationPicker as ClassificationFilter,
  Field,
  FilterSelect,
  Input,
  Select,
} from '../../components/ui';
import ExperiencePaper from '../../components/ExperiencePaper';
import { useEffect, useRef, useState } from 'react';
import type { WorkspaceRecord } from '../../api/importWorkspace';
import type { ExperienceFormat } from '../../api/experience';
import type { ExamGrade, ExamItem } from './mockExamBuilder';
import { availableQuestionScope } from './mockExamBuilder';
import MockExamQuestionDetails from './MockExamQuestionDetails';
import { sourceTitle } from './mockExamSources';

import type { ClassificationValue } from '../../components/classificationFilterModel';
import { groupFilterYears } from '../../components/filterOptions';
import {
  ALL,
  classificationConditions,
  explanationValue,
  filterValue,
  firstPeriods,
  getRecordYears,
} from '../../api/questionSearch';
import {
  useQuestionSearch,
  type QuestionCache,
} from '../../hooks/useQuestionSearch';

export default function MockExamQuestionPicker({
  formats,
  fields,
  subfields,
  grade,
  stage,
  isUsed,
  onSelect,
  onClose,
  cache,
}: {
  formats: ExperienceFormat[];
  fields: { id: number; name: string }[];
  subfields: { id: number; field_id: number; name: string }[];
  grade: ExamGrade;
  stage: '1' | '2';
  isUsed: (item: ExamItem) => boolean;
  onSelect: (item: ExamItem, record?: WorkspaceRecord) => void;
  onClose: () => void;
  /** 読み込んだ問題を覚えておく入れ物（画面を離れるまで使い回す） */
  cache?: QuestionCache;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [search, setSearch] = useState('');
  // '' は「ーーー」（選択なし）、ALL は「すべての〇〇」
  const [year, setYear] = useState('');
  const [classification, setClassification] = useState<ClassificationValue>({
    field: '',
    subfield: '',
  });
  const [explanation, setExplanation] = useState('');
  const [period, setPeriod] = useState('');
  const [source, setSource] = useState('question');
  const [selected, setSelected] = useState<number | null>(null);
  const [subNumber, setSubNumber] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [years, setYears] = useState<number[]>([]);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    let active = true;
    getRecordYears()
      .then((value) => {
        if (active) setYears(value[stage === '1' ? 'first' : 'second'][grade]);
      })
      .catch(() => {
        if (active) setYears([]);
      });
    return () => {
      active = false;
    };
  }, [grade, stage]);
  // 級と試験区分は決まっているので、それ以外の条件を1つ以上選んでから読む。
  // 「すべての〇〇」も選んだことになる。
  const hasCondition = Boolean(
    year ||
    (stage === '1' && period) ||
    classification.field ||
    classification.subfield ||
    explanation ||
    search.trim() ||
    source === 'registered-experience',
  );
  const found = useQuestionSearch(
    source !== 'experience' && hasCondition
      ? {
          stage,
          grade,
          year: filterValue(year),
          period: stage === '1' ? filterValue(period) : '',
          ...classificationConditions(classification),
          explanation: explanationValue(explanation),
          keyword: search,
        }
      : null,
    cache,
  );
  const choices = found.records.filter(
    (row) =>
      source !== 'registered-experience' ||
      [
        ...Object.values(row.editor_state?.formats ?? {}),
        ...Object.values(row.editor_state?.blank_formats ?? {}),
      ].includes('experience'),
  );
  const templates = formats.filter(
    (row) => stage === '2' && row.grade === grade && row.title.includes(search),
  );
  const record = choices.find((row) => row.question_id === selected);
  const template = templates.find(
    (row) => row.experience_format_id === selected,
  );
  const picked: ExamItem | null =
    source === 'experience'
      ? template
        ? {
            question_id: null,
            experience_format_id: template.experience_format_id,
          }
        : null
      : record
        ? {
            question_id: stage === '1' ? null : record.question_id,
            ...(stage === '1'
              ? { first_exam_question_id: record.question_id }
              : {}),
            experience_format_id: null,
            sub_question_number: subNumber,
          }
        : null;
  function reset() {
    setSelected(null);
    setSubNumber(null);
    setPage(1);
  }
  return (
    <QuestionPicker
      ref={dialog}
      titleId="mock-picker-title"
      onClose={onClose}
      onDismiss={() => dialog.current?.close()}

      searchLabel={
        source === 'experience' ? 'フォーマット名で検索' : '問題文で検索'
      }
      search={search}
      onSearchChange={(value) => {
        setSearch(value);
        reset();
      }}
      filters={
        <>
          <FilterSelect
            label="問題の種類"
            value={source}
            onChange={(next) => {
              setSource(next);
              reset();
            }}
            options={[
              { value: 'question', label: '登録済みの試験問題' },
              // 経験記述は2次だけにあるので、1次の模擬試験では出さない
              ...(stage === '1'
                ? []
                : [
                    {
                      value: 'registered-experience',
                      label: '登録済みの経験記述問題',
                    },
                    { value: 'experience', label: '経験記述フォーマット' },
                  ]),
            ]}
          />
          <label>
            級<Input value={`${grade}級`} readOnly />
          </label>
          {source !== 'experience' && (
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
              <FilterSelect
                label="区分"
                value={period}
                // 区分は1次だけにあるので、2次の模擬試験では選べない
                disabled={stage !== '1'}
                disabledReason="1次の模擬試験で選べます"
                onChange={(next) => {
                  setPeriod(next);
                  reset();
                }}
                options={[
                  { value: '', label: 'ーーー' },
                  { value: ALL, label: 'すべての区分' },
                  ...firstPeriods(grade).map((value) => ({
                    value,
                    label: value,
                  })),
                ]}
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
        source === 'experience'
          ? { count: templates.length }
          : {
              count: choices.length,
              hasCondition,
              ...found,
              hint: `${stage === '1' ? '年度・区分・分類・解説' : '年度・分類・解説'}のどれかを選ぶか、問題文で検索すると、該当する問題を読み込みます。全件を見るときは「すべての〇〇」を選んでください。`,
            }
      }

      page={page}
      onPageChange={setPage}
      rows={
        <>
          {source === 'experience'
            ? templates.slice((page - 1) * 20, page * 20).map((row) => (
                <Button
                  type="button"
                  className="mock-window-result"
                  key={row.experience_format_id}
                  aria-pressed={selected === row.experience_format_id}
                  onClick={() => setSelected(row.experience_format_id)}
                >
                  <strong>{row.title}</strong>
                  <small>経験記述フォーマット・{row.sections.length}項目</small>
                </Button>
              ))
            : choices.slice((page - 1) * 20, page * 20).map((row) => (
                <Button
                  type="button"
                  className="mock-window-result"
                  key={row.question_id}
                  aria-pressed={selected === row.question_id}
                  onClick={() => {
                    setSelected(row.question_id);
                    setSubNumber(
                      availableQuestionScope(
                        row.question_id,
                        (row.sub_questions ?? [])
                          .filter((sub) =>
                            row.blanks.some(
                              (blank) =>
                                blank.sub_question_number === sub.number,
                            ),
                          )
                          .map((sub) => sub.number),
                        isUsed,
                      ),
                    );
                  }}
                >
                  <strong>{sourceTitle(row)}</strong>
                  <span>{row.text.slice(0, 120)}</span>
                </Button>
              ))}
        </>
      }
      preview={
        <>
          {record && source !== 'experience' ? (
            <>
              <h3>{sourceTitle(record)}</h3>
              <div className="mock-heading-row">
                <Field as="div">
                  選ぶ範囲
                  <Select
                    label="選ぶ範囲"
                    value={subNumber ?? ''}
                    onValueChange={(value) =>
                      setSubNumber(value ? Number(value) : null)
                    }
                  >
                    <option
                      value=""
                      disabled={
                        stage !== '1' &&
                        isUsed({
                          question_id: record.question_id,
                          experience_format_id: null,
                        })
                      }
                    >
                      大問全体
                    </option>
                    {record.sub_questions
                      ?.filter((sub) =>
                        record.blanks.some(
                          (blank) => blank.sub_question_number === sub.number,
                        ),
                      )
                      .map((sub) => (
                        <option
                          key={sub.number}
                          value={sub.number}
                          disabled={isUsed({
                            question_id: record.question_id,
                            experience_format_id: null,
                            sub_question_number: sub.number,
                          })}
                        >
                          小問{sub.number}のみ
                        </option>
                      ))}
                  </Select>
                </Field>
                <Button
                  variant="primary"
                  className="mock-primary"
                  type="button"
                  disabled={!picked || isUsed(picked)}
                  onClick={() => {
                    if (picked) onSelect(picked, record);
                  }}
                >
                  {picked && isUsed(picked)
                    ? '選択済みの範囲です'
                    : 'この問題を選ぶ'}
                </Button>
              </div>
              <MockExamQuestionDetails record={record} subNumber={subNumber} />
            </>
          ) : template && source === 'experience' ? (
            <>
              <h3>{template.title}</h3>
              <ExperiencePaper
                document={template.document}
                sections={template.sections}
                renderSection={(row, index) => (
                  <p key={index}>
                    <strong>{row.label}</strong>
                    <br />
                    {row.hint}
                  </p>
                )}
              />
              <Button
                variant="primary"
                className="mock-primary"
                type="button"
                disabled={!picked || isUsed(picked)}
                onClick={() => {
                  if (picked) onSelect(picked);
                }}
              >
                このフォーマットを選ぶ
              </Button>
            </>
          ) : (
            <p>左側の問題を選ぶと、ここに内容を表示します。</p>
          )}
        </>
      }
    />
  );
}
