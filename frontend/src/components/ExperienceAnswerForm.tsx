import { AutoTextarea, Button, Field, Select } from './ui';
import ExperiencePaper from './ExperiencePaper';
import { QuestionFigures } from './question';
import { useEffect, useState } from 'react';
import {
  getActiveExperienceFormats,
  saveExperienceAnswer,
  type ExperienceAnswer,
  type ExperienceFormat,
} from '../api/experience';
import '../styles/written-answers.css';

const MAX_CHARS = 5000;

// 経験記述を書いて保存する部品（F35）。記述の振り返り（S07）で使い、
// 問題画面（S04）の模擬試験では担当Dが mockExamId と grade を渡して置く
export default function ExperienceAnswerForm({
  mockExamId = null,
  grade,
  editing,
  onSaved,
  onCancel,
  onBusyChange,
}: {
  mockExamId?: number | null;
  // 渡したときは、その級のフォーマットだけを出す
  grade?: '1' | '2';
  // 書き直すときの答え。フォーマットは変えられない
  editing?: ExperienceAnswer;
  onSaved: (answer: ExperienceAnswer) => void;
  onCancel?: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [formats, setFormats] = useState<ExperienceFormat[] | null>(null);
  const [formatId, setFormatId] = useState<number | null>(
    editing?.experience_format_id ?? null,
  );
  const [answers, setAnswers] = useState<string[]>(editing?.answers ?? []);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (editing) return;
    let active = true;
    getActiveExperienceFormats()
      .then((value) => {
        if (!active) return;
        const shown = value.filter((item) => !grade || item.grade === grade);
        setFormats(shown);
        if (shown.length === 1) {
          setFormatId(shown[0].experience_format_id);
          setAnswers(shown[0].sections.map(() => ''));
        }
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : '経験記述のフォーマットを取得できませんでした。',
          );
      });
    return () => {
      active = false;
    };
  }, [editing, grade]);
  const format = editing
    ? {
        title: editing.title,
        grade: editing.grade,
        sections: editing.sections,
        document: editing.document,
      }
    : formats?.find((item) => item.experience_format_id === formatId);
  async function save() {
    if (!format || formatId === null || saving) return;
    if (!answers.some((answer) => answer.trim())) {
      setError('どこか1つは書いてください。');
      return;
    }
    setSaving(true);
    onBusyChange?.(true);
    setError('');
    try {
      onSaved(
        await saveExperienceAnswer(
          {
            experience_format_id: formatId,
            answers,
            mock_exam_id: editing ? editing.mock_exam_id : mockExamId,
            expected_updated_at: editing?.updated_at,
          },
          editing?.experience_answer_id,
        ),
      );
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : '保存できませんでした。',
      );
    } finally {
      setSaving(false);
      onBusyChange?.(false);
    }
  }
  if (!editing && !formats)
    return error ? (
      <p role="alert">{error}</p>
    ) : (
      <p role="status">経験記述のフォーマットを読み込んでいます…</p>
    );
  if (!editing && formats?.length === 0)
    return (
      <p className="empty-records">
        今は書ける経験記述のフォーマットがありません。管理者がフォーマットを用意すると書けるようになります。
      </p>
    );
  return (
    <form
      className="experience-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <fieldset disabled={saving}>
        <legend>{editing ? '経験記述を書き直す' : '経験記述を書く'}</legend>
        {!editing && formats && formats.length > 1 && (
          <Field as="div" className="dialog-field">
            フォーマット
            <Select
              disabled={saving}
              label="フォーマット"
              value={formatId ?? ''}
              onValueChange={(value) => {
                const next = formats.find(
                  (item) => item.experience_format_id === Number(value),
                );
                if (
                  answers.some((answer) => answer.trim()) &&
                  !window.confirm(
                    'フォーマットを変えると、書いた答えは消えます。変えますか？',
                  )
                )
                  return;
                setFormatId(next?.experience_format_id ?? null);
                setAnswers(next ? next.sections.map(() => '') : []);
              }}
            >
              <option value="" disabled>
                選んでください
              </option>
              {formats.map((item) => (
                <option
                  key={item.experience_format_id}
                  value={item.experience_format_id}
                >
                  {item.title}（{item.grade}級）
                </option>
              ))}
            </Select>
          </Field>
        )}
        {format && (
          <>
            <p className="experience-form-title">
              {format.title}（{format.grade}級）
            </p>
            <QuestionFigures
              figures={editing?.problem_images}
              alt="経験記述問題の図"
            />
            <ExperiencePaper
              document={format.document}
              sections={format.sections}
              renderSection={(section, index) => {
                const limit = section.max_chars ?? MAX_CHARS;
                const value = answers[index] ?? '';
                return (
                  <label className="dialog-field" key={index}>
                    {section.label}
                    {section.hint && (
                      <small className="experience-form-hint">
                        {section.hint}
                      </small>
                    )}
                    <AutoTextarea
                      value={value}
                      maxLength={limit}
                      rows={3}
                      onChange={(event) =>
                        setAnswers((current) =>
                          current.map((answer, at) =>
                            at === index ? event.target.value : answer,
                          ),
                        )
                      }
                    />
                    <small className="experience-form-count">
                      {value.length} / {limit}文字
                    </small>
                  </label>
                );
              }}
            />
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="experience-form-actions">
          <Button
            variant="primary"
            className="dialog-primary"
            type="submit"
            disabled={!format || saving}
          >
            {saving ? '保存しています…' : '保存する'}
          </Button>
          {onCancel && (
            <Button type="button" onClick={onCancel}>
              やめる
            </Button>
          )}
        </div>
      </fieldset>
    </form>
  );
}
