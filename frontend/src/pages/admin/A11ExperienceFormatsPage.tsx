import {
  AutoTextarea,
  Button,
  Field,
  Input,
  Select,
  Tabs,
} from '../../components/ui';
import { scrollExperiencePreview } from '../../experience/previewScroll';

import { useEffect, useRef, useState } from 'react';
import {
  deleteExperienceFormat,
  getAdminExperienceFormats,
  saveExperienceFormat,
  type ExperienceFormat,
  type ExperienceFormatDraft,
} from '../../api/experience';
import LearnerHeader from '../../components/LearnerHeader';
import { usePreviewAccess } from '../../components/PreviewAccessContext';
import '../../styles/written-answers.css';
import '../../styles/experience-paper.css';
import ExperiencePaper from '../../components/ExperiencePaper';
import { emptyDocument, paperTemplate } from '../../experience/paperTemplate';
import {
  editorTabs,
  sectionTab,
  documentTab,
  selectedEditorSection,
  type EditorTab,
} from '../../experience/editorSections';
import { useHistoryLeave } from '../../navigation/usePageRoute';

const MAX_SECTIONS = 30;
const emptySection = (group?: 'overview' | 'question1' | 'question2') => ({
  group,
  label: '',
  hint: '',
  max_chars: null,
});
const emptyDraft = paperTemplate;
const documentFields = [
  ['introduction', '問題文・全体の説明', 4000],
  ['overview_title', '問題用紙の「工事概要」というタイトル', 100],
  ['overview_instruction', '工事概要の記入項目より上に表示する問題文', 4000],
  ['question1_title', '問題用紙の「設問1」というタイトル', 100],
  ['question1_instruction', '設問1の記入項目より上に表示する問題文', 4000],
  ['question2_title', '問題用紙の「設問2」というタイトル', 100],
  ['question2_instruction', '設問2の記入項目より上に表示する問題文', 4000],
] as const;

// 経験記述のフォーマット（A11・F35）。登録したもののうち「学習者に出す」にしたものが学習者に出る
export default function A11ExperienceFormatsPage({
  onHome,
  onMyPage,
  onExit,
}: {
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
}) {
  const { onAdmin } = usePreviewAccess();
  const [formats, setFormats] = useState<ExperienceFormat[] | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState<ExperienceFormatDraft>(emptyDraft);
  const [saving, setSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<EditorTab>('problem');
  const [selectedByTab, setSelectedByTab] = useState<
    Partial<Record<EditorTab, number | null>>
  >({});
  const activeSection = selectedEditorSection(
    draft.sections,
    activeTab,
    selectedByTab[activeTab],
  );
  const previewPanel = useRef<HTMLElement>(null);
  const [previewRequest, setPreviewRequest] = useState(0);
  function selectItem(tab: EditorTab, index: number | null) {
    setSelectedByTab((current) => ({ ...current, [tab]: index }));
    setPreviewRequest((value) => value + 1);
  }
  function selectTab(tab: EditorTab) {
    setActiveTab(tab);
    setPreviewRequest((value) => value + 1);
  }
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const panel = previewPanel.current;
      if (!panel) return;
      const key =
        activeSection === null ? activeTab : `section-${activeSection}`;
      scrollExperiencePreview(
        panel,
        key,
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth',
      );
    });
    return () => cancelAnimationFrame(frame);
  }, [activeTab, activeSection, previewRequest, editingId]);
  const working = useRef(false);
  const [base, setBase] = useState(() => JSON.stringify(emptyDraft()));
  const dirty = JSON.stringify(draft) !== base;
  const hasAnswers =
    (formats?.find((item) => item.experience_format_id === editingId)
      ?.answer_count ?? 0) > 0;
  function leave(action: () => void) {
    if (working.current) return;
    if (
      dirty &&
      !window.confirm('未保存の編集があります。保存せずに移動しますか？')
    )
      return;
    action();
  }
  useHistoryLeave(leave);
  useEffect(() => {
    if (!dirty) return;
    const listener = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', listener);
    return () => window.removeEventListener('beforeunload', listener);
  }, [dirty]);
  useEffect(() => {
    let active = true;
    getAdminExperienceFormats()
      .then((value) => {
        if (!active) return;
        setFormats(value);
        setError('');
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : 'フォーマットを取得できませんでした。',
          );
      });
    return () => {
      active = false;
    };
  }, [reload]);
  function startEdit(format: ExperienceFormat) {
    if (
      working.current ||
      (dirty &&
        !window.confirm(
          '未保存の編集があります。別のフォーマットを開きますか？',
        ))
    )
      return;
    setEditingId(format.experience_format_id);
    setActiveTab('problem');
    setSelectedByTab({});
    const next = {
      title: format.title,
      grade: format.grade,
      sections: format.sections.map((section) => ({ ...section })),
      is_active: format.is_active,
      expected_updated_at: format.updated_at,
      document: format.document,
    };
    setDraft(next);
    setBase(JSON.stringify(next));
    setNotice('');
    window.scrollTo({ top: 0 });
  }
  function reset() {
    setActiveTab('problem');
    setSelectedByTab({});
    setEditingId(null);
    const next = emptyDraft();
    setDraft(next);
    setBase(JSON.stringify(next));
  }
  function setSection(
    index: number,
    change: Partial<(typeof draft.sections)[0]>,
  ) {
    setDraft((current) => ({
      ...current,
      sections: current.sections.map((section, at) =>
        at === index ? { ...section, ...change } : section,
      ),
    }));
  }
  function removeSection(index: number) {
    setDraft((current) => ({
      ...current,
      sections: current.sections.filter((_, at) => at !== index),
    }));
    setSelectedByTab((current) =>
      Object.fromEntries(
        Object.entries(current).map(([tab, selected]) => [
          tab,
          selected == null
            ? selected
            : selected === index
              ? undefined
              : selected > index
                ? selected - 1
                : selected,
        ]),
      ),
    );
  }
  async function save() {
    if (working.current) return;
    const invalidSection = draft.sections.findIndex((s) => !s.label.trim());
    if (!draft.title.trim() || invalidSection >= 0) {
      if (invalidSection >= 0) {
        const tab = sectionTab(draft.sections[invalidSection]);
        setActiveTab(tab);
        setSelectedByTab((current) => ({ ...current, [tab]: invalidSection }));
      }
      setNotice('名前と、すべての欄の設問を入れてください。');
      return;
    }
    working.current = true;
    setSaving(true);
    setNotice('');
    try {
      await saveExperienceFormat(draft, editingId ?? undefined);
      setNotice(
        editingId
          ? 'フォーマットを保存しました。'
          : 'フォーマットを登録しました。',
      );
      reset();
      setReload((value) => value + 1);
    } catch (reason) {
      setNotice(
        reason instanceof Error ? reason.message : '保存できませんでした。',
      );
    } finally {
      working.current = false;
      setSaving(false);
    }
  }
  async function remove(format: ExperienceFormat) {
    if (
      working.current ||
      !window.confirm(`「${format.title}」を削除しますか？元に戻せません。`)
    )
      return;
    working.current = true;
    setSaving(true);
    setNotice('');
    try {
      await deleteExperienceFormat(format.experience_format_id);
      if (editingId === format.experience_format_id) reset();
      setNotice('フォーマットを削除しました。');
      setReload((value) => value + 1);
    } catch (reason) {
      setNotice(
        reason instanceof Error ? reason.message : '削除できませんでした。',
      );
    } finally {
      working.current = false;
      setSaving(false);
    }
  }
  return (
    <div className="home-page">
      <LearnerHeader
        activePage="admin"
        onHome={() => leave(onHome)}
        onMyPage={() => leave(onMyPage)}
        onExit={() => leave(onExit)}
      />
      <main className="home-content mypage-content experience-formats">
        <div className="mypage-title-row">
          <div>
            <h1 data-page-title tabIndex={-1}>
              経験記述のフォーマット
            </h1>
            <p>
              問題文・工事概要・設問の言葉を編集できます。右側のプレビューで、学習者に表示する内容を確認してください。
            </p>
          </div>
          <Button
            className="mypage-back"
            type="button"
            onClick={() => leave(onAdmin)}
          >
            ← 管理者メニューへ
          </Button>
        </div>
        {notice && (
          <p className="written-notice" role="status">
            {notice}
          </p>
        )}
        <div className="experience-editor-workspace">
          <form
            className="quiz-card experience-format-form"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <div className="experience-form-actions experience-save-toolbar">
              <Button
                variant="primary"
                className="dialog-primary"
                type="submit"
                disabled={saving}
              >
                {saving
                  ? '保存しています…'
                  : editingId
                    ? '保存する'
                    : '登録する'}
              </Button>
              {editingId && (
                <Button
                  type="button"
                  disabled={saving}
                  onClick={() => leave(reset)}
                >
                  編集をやめる
                </Button>
              )}
              <small>{dirty ? '未保存の変更あり' : '変更なし'}</small>
            </div>
            <fieldset disabled={saving}>
              <legend>
                {editingId
                  ? 'フォーマットを編集する'
                  : 'フォーマットを登録する'}
              </legend>
              <label className="dialog-field">
                名前
                <Input
                  value={draft.title}
                  maxLength={100}
                  onChange={(event) =>
                    setDraft({ ...draft, title: event.target.value })
                  }
                />
              </label>
              <Field as="div" className="dialog-field">
                級
                <Select
                  disabled={saving}
                  label="級"
                  value={draft.grade}
                  onValueChange={(value) =>
                    setDraft({
                      ...draft,
                      grade: value as '1' | '2',
                    })
                  }
                >
                  <option value="1">1級</option>
                  <option value="2">2級</option>
                </Select>
              </Field>
              <div className="experience-template-actions">
                <Button
                  type="button"
                  disabled={hasAnswers}
                  onClick={() => {
                    if (
                      !window.confirm(
                        '問題文と解答欄を、画像のひな形に置き換えますか？未保存の編集は置き換わります。',
                      )
                    )
                      return;
                    setDraft({
                      ...paperTemplate(),
                      title: draft.title,
                      grade: draft.grade,
                      is_active: draft.is_active,
                      expected_updated_at: draft.expected_updated_at,
                    });
                    setActiveTab('problem');
                    setSelectedByTab({});
                  }}
                >
                  画像のひな形を入れ直す
                </Button>
                <small>保存するまでは、登録済みの内容は変わりません。</small>
              </div>
              <Tabs
                className="experience-editor-tabs"
                label="編集する項目"
                idPrefix="experience"
                withPanels
                items={editorTabs.map((tab) => ({
                  value: tab.id,
                  label: tab.label,
                }))}
                value={activeTab}
                onChange={selectTab}
              />
              {editorTabs.map((tab) => {
                const selected = selectedEditorSection(
                  draft.sections,
                  tab.id,
                  selectedByTab[tab.id],
                );
                const positions = draft.sections
                  .map((section, index) => ({ section, index }))
                  .filter(({ section }) => sectionTab(section) === tab.id);
                return (
                  <section
                    key={tab.id}
                    id={`experience-panel-${tab.id}`}
                    role="tabpanel"
                    aria-labelledby={`experience-tab-${tab.id}`}
                    hidden={activeTab !== tab.id}
                  >
                    <h2>{tab.label}の編集</h2>
                    <p>
                      編集する場所を選んでください。プレビューの項目名を押しても選べます。
                    </p>
                    <nav
                      className="experience-item-nav"
                      aria-label={`${tab.label}の編集箇所`}
                    >
                      <Button
                        type="button"
                        aria-pressed={selected === null}
                        onClick={() => selectItem(tab.id, null)}
                      >
                        {tab.id === 'problem'
                          ? '全体の問題文'
                          : `${tab.label}の説明文`}
                      </Button>
                      {positions.map(({ section, index }, order) => (
                        <Button
                          type="button"
                          key={index}
                          aria-pressed={selected === index}
                          title={section.label || '新しい記入項目'}
                          onClick={() => selectItem(tab.id, index)}
                        >
                          <small>記入項目 {order + 1}</small>
                          <span>
                            {section.label || '新しい記入項目（未入力）'}
                          </span>
                        </Button>
                      ))}
                    </nav>
                    {selected === null ? (
                      <div className="experience-editor-block">
                        <h3>
                          {tab.label} ＞{' '}
                          {tab.id === 'problem'
                            ? '全体の問題文'
                            : '記入項目の前に表示する説明'}
                        </h3>
                        {documentFields
                          .filter(([key]) => documentTab(key) === tab.id)
                          .map(([key, label, limit]) => (
                            <label className="dialog-field" key={key}>
                              {label}
                              <AutoTextarea
                                value={draft.document?.[key] ?? ''}
                                maxLength={limit}
                                rows={limit === 100 ? 1 : 4}
                                onChange={(event) =>
                                  setDraft({
                                    ...draft,
                                    document: {
                                      ...emptyDocument(),
                                      ...draft.document,
                                      [key]: event.target.value,
                                    },
                                  })
                                }
                              />
                            </label>
                          ))}
                      </div>
                    ) : (
                      draft.sections.map((section, index) =>
                        selected === index ? (
                          <section
                            className="experience-item-editor"
                            key={index}
                            id={`experience-section-${index}`}
                          >
                            <h3>
                              {tab.label} ＞ {section.label || '新しい記入項目'}
                            </h3>
                            <label className="dialog-field">
                              問題用紙に表示する項目名・問いかけ
                              <AutoTextarea
                                rows={2}
                                value={section.label}
                                maxLength={100}
                                placeholder="例：（1）工事名"
                                onChange={(event) =>
                                  setSection(index, {
                                    label: event.target.value,
                                  })
                                }
                              />
                            </label>
                            <p className="experience-item-help">
                              この文の下に、学習者が答えを書く欄を表示します。
                            </p>
                            <details className="experience-item-options">
                              <summary>
                                補足説明・文字数などを設定する（任意）
                              </summary>
                              <label className="dialog-field">
                                この記入項目の下に表示する補足説明
                                <AutoTextarea
                                  value={section.hint}
                                  maxLength={500}
                                  rows={2}
                                  onChange={(event) =>
                                    setSection(index, {
                                      hint: event.target.value,
                                    })
                                  }
                                />
                              </label>
                              <label className="dialog-field">
                                学習者が入力できる文字数の上限（任意）
                                <Input
                                  type="number"
                                  min={1}
                                  max={5000}
                                  value={section.max_chars ?? ''}
                                  onChange={(event) =>
                                    setSection(index, {
                                      max_chars: event.target.value
                                        ? Math.min(
                                            5000,
                                            Math.max(
                                              1,
                                              Number(event.target.value),
                                            ),
                                          )
                                        : null,
                                    })
                                  }
                                />
                              </label>
                              <Field as="div" className="dialog-field">
                                この記入項目を表示する区分
                                <Select
                                  disabled={saving}
                                  label="この記入項目を表示する区分"
                                  value={section.group ?? ''}
                                  onValueChange={(value) =>
                                    setSection(index, {
                                      group:
                                        (value as
                                          | 'overview'
                                          | 'question1'
                                          | 'question2') || undefined,
                                    })
                                  }
                                >
                                  <option value="">問題文・その他</option>
                                  <option value="overview">工事概要</option>
                                  <option value="question1">設問1</option>
                                  <option value="question2">設問2</option>
                                </Select>
                              </Field>
                              {draft.sections.length > 1 && !hasAnswers && (
                                <Button
                                  type="button"
                                  onClick={() => removeSection(index)}
                                >
                                  この記入項目を削除
                                </Button>
                              )}
                            </details>
                          </section>
                        ) : null,
                      )
                    )}
                    {hasAnswers && (
                      <p className="written-notice">
                        回答が保存されているため、記入項目の追加・削除はできません。文言は編集できます。
                      </p>
                    )}
                    <Button
                      type="button"
                      disabled={
                        hasAnswers || draft.sections.length >= MAX_SECTIONS
                      }
                      onClick={() => {
                        setSelectedByTab((current) => ({
                          ...current,
                          [tab.id]: draft.sections.length,
                        }));
                        setDraft({
                          ...draft,
                          sections: [
                            ...draft.sections,
                            emptySection(
                              tab.id === 'problem' ? undefined : tab.id,
                            ),
                          ],
                        });
                      }}
                    >
                      ＋ {tab.label}に記入項目を追加
                    </Button>
                  </section>
                );
              })}
              <label className="experience-active">
                <Input
                  type="checkbox"
                  checked={draft.is_active}
                  onChange={(event) =>
                    setDraft({ ...draft, is_active: event.target.checked })
                  }
                />
                学習者に出す
              </label>
            </fieldset>
          </form>
          <aside
            ref={previewPanel}
            className="quiz-card experience-preview"
            aria-label="経験記述の問題プレビュー"
          >
            <h2>問題用紙のプレビュー</h2>
            <p>
              {draft.title || 'フォーマット名（未入力）'} ／ {draft.grade}級
            </p>
            <ExperiencePaper
              document={draft.document}
              sections={draft.sections}
              renderSection={(section, index) => (
                <div
                  data-experience-preview-id={`section-${index}`}
                  className={`experience-preview-answer ${activeSection === index ? 'is-editing' : ''}`}
                >
                  {activeSection === index && (
                    <small className="experience-editing-label">
                      この項目を編集中
                    </small>
                  )}
                  <h4>
                    <Button
                      type="button"
                      className="experience-preview-select"
                      aria-label={`${section.label || '新しい記入項目'}を編集する`}
                      onClick={() => {
                        const tab = sectionTab(section);
                        setActiveTab(tab);
                        selectItem(tab, index);
                      }}
                    >
                      {section.label || '新しい記入項目（未入力）'}
                    </Button>
                  </h4>
                  {section.hint && <p>{section.hint}</p>}
                  <div
                    className="experience-preview-lines"
                    aria-hidden="true"
                  />
                  {section.max_chars && (
                    <small>{section.max_chars}文字以内</small>
                  )}
                </div>
              )}
            />
          </aside>
        </div>
        <section className="mypage-records" aria-labelledby="formats-title">
          <h2 id="formats-title">登録したフォーマット</h2>
          {error ? (
            <div role="alert">
              {error}
              <Button
                type="button"
                onClick={() => {
                  setError('');
                  setReload((value) => value + 1);
                }}
              >
                再読み込み
              </Button>
            </div>
          ) : !formats ? (
            <p role="status">フォーマットを読み込んでいます…</p>
          ) : formats.length === 0 ? (
            <p className="empty-records">
              まだフォーマットがありません。上から登録してください。
            </p>
          ) : (
            <ul className="experience-answer-list">
              {formats.map((format) => (
                <li
                  key={format.experience_format_id}
                  className="experience-answer"
                >
                  <div className="experience-answer-heading">
                    <h3>
                      {format.title}（{format.grade}級）
                    </h3>
                    <span
                      className={`written-badge ${format.is_active ? 'is-correct' : ''}`}
                    >
                      {format.is_active ? '学習者に出す' : '出さない'}
                    </span>
                  </div>
                  <p className="experience-answer-date">
                    欄：{format.sections.map((s) => s.label).join('／')}
                    ・書かれた答え {format.answer_count ?? 0}件
                  </p>
                  <div className="experience-form-actions">
                    <Button type="button" onClick={() => startEdit(format)}>
                      編集する
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      disabled={(format.answer_count ?? 0) > 0}
                      title={
                        (format.answer_count ?? 0) > 0
                          ? '答えがあるので削除できません。「学習者に出す」を外してください。'
                          : undefined
                      }
                      onClick={() => void remove(format)}
                    >
                      削除する
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
