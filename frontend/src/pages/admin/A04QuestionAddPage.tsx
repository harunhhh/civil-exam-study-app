import { Button, FileInput, Message } from '../../components/ui';
import PairedQuestionAddPage from './PairedQuestionAddPage';
import { useEffect, useRef, useState } from 'react';
import LearnerHeader from '../../components/LearnerHeader';
import FloatingNotice from '../../components/FloatingNotice';
import LocalImage from '../../components/LocalImage';
import { usePreviewAccess } from '../../components/PreviewAccessContext';
import {
  emptyQuestion,
  emptyBlank,
  importQuestions,
  validateQuestion,
  type QuestionDraft,
} from './questionImport';
import '../../styles/question-add.css';
import { formatEraYear } from '../../utils/era';
function PreviewQuestionAddPage({
  onHome,
  onMyPage,
  onExit,
}: {
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
}) {
  const { onAdmin } = usePreviewAccess();
  const [draft, setDraft] = useState(emptyQuestion);
  const [candidates, setCandidates] = useState<QuestionDraft[]>([]);
  const confirmedImages = useRef(new Map<number, File>());
  const [confirmed, setConfirmed] = useState<number[]>([]);
  const [current, setCurrent] = useState(0);
  const [sourceName, setSourceName] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [checked, setChecked] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [image, setImage] = useState<File | null>(null);
  const imagePreviewRef = useRef<HTMLImageElement>(null);
  const [busy, setBusy] = useState(false);
  const imageRef = useRef<HTMLInputElement>(null);
  const sourceRef = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const confirmRef = useRef<HTMLDivElement>(null);
  const readVersion = useRef(0);
  useEffect(
    () => () => {
      readVersion.current++;
    },
    [],
  );
  useEffect(() => {
    if (!image) return;
    const url = URL.createObjectURL(image);
    if (imagePreviewRef.current) imagePreviewRef.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [image]);
  useEffect(() => {
    if (errors.length) errorRef.current?.focus();
  }, [errors]);
  useEffect(() => {
    if (checked) confirmRef.current?.focus();
  }, [checked]);
  function canDiscard() {
    return (
      !dirty ||
      window.confirm('入力中の内容を破棄しますか？まだ登録されていません。')
    );
  }
  function leave(callback: () => void) {
    if (canDiscard()) callback();
  }
  function edit(update: Partial<QuestionDraft>) {
    setDraft((prev) => ({ ...prev, ...update }));
    setDirty(true);
    setChecked(false);
    setErrors([]);
  }
  function load(next: QuestionDraft, index: number) {
    setDraft(structuredClone(next));
    setCurrent(index);
    setImage(confirmedImages.current.get(index) ?? null);
    if (imageRef.current) imageRef.current.value = '';
    setChecked(false);
    setErrors([]);
    setDirty(true);
  }
  async function readSource(file: File | undefined) {
    if (!file) return;
    if (!canDiscard()) {
      if (sourceRef.current) sourceRef.current.value = '';
      return;
    }
    const version = ++readVersion.current;
    setNotice('');
    setErrors([]);
    if (file.size > 10 * 1024 * 1024) {
      setNotice('元ファイルは10MB以下を選んでください（プレビューの仮上限）。');
      return;
    }
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext !== 'pdf' && ext !== 'csv') {
      setNotice('PDFまたはCSVを選んでください。');
      return;
    }
    if (ext === 'pdf') {
      setSourceName(file.name);
      setCandidates([]);
      setWarnings([]);
      setNotice(
        'PDFを選択しました。PDF→CSV変換はサーバー接続後に利用できます。いまは右側に手入力できます。',
      );
      return;
    }
    setBusy(true);
    try {
      const bytes = await file.arrayBuffer();
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      const result = importQuestions(text);
      if (version !== readVersion.current) return;
      setSourceName(file.name);
      confirmedImages.current.clear();
      setConfirmed([]);
      setCandidates(result.questions);
      setWarnings(result.warnings);
      load(result.questions[0], 0);
      setNotice(
        `${result.questions.length}問を読み込みました。内容を確認して修正してください。`,
      );
    } catch (error) {
      if (version === readVersion.current)
        setNotice(
          error instanceof Error
            ? error.message
            : 'CSVを読み込めませんでした。UTF-8のファイルを確認してください。',
        );
    } finally {
      if (version === readVersion.current) setBusy(false);
    }
  }
  return (
    <div className="home-page">
      <a className="skip-link" href="#question-add-main">
        本文へ移動
      </a>
      <LearnerHeader
        activePage="admin"
        onHome={() => leave(onHome)}
        onMyPage={() => leave(onMyPage)}
        onExit={() => leave(onExit)}
        onAdminNavigate={() => leave(onAdmin)}
      />
      <main
        id="question-add-main"
        className="home-content question-add-content"
      >
        <div className="home-preview-note">
          開発用プレビュー <span>PDF変換・問題登録APIは未接続です。</span>
        </div>
        <div className="admin-title-row">
          <div>
            <p className="home-eyebrow">一問ずつ、学びを増やす。</p>
            <h1 data-page-title tabIndex={-1}>
              問題追加
            </h1>
            <p>ファイルから読み込むか、直接入力して1問ずつ確認します。</p>
          </div>
          <Button type="button" onClick={() => leave(onAdmin)}>
            ← 管理者メニューへ
          </Button>
        </div>
        <div className="question-add-layout">
          <aside className="quiz-card question-source">
            <h2>元のファイル</h2>
            <div className="question-file-box">
              PDF・CSVを選ぶ
              <FileInput
                aria-label="元のPDF・CSV"
                accept=".pdf,.csv"
                ref={sourceRef}
                disabled={busy}
                fileNames={sourceName ? [sourceName] : []}
                onRemoveFile={() => {
                  setSourceName('');
                  setNotice('');
                }}
                onChange={(event) => void readSource(event.target.files?.[0])}
              />
            </div>
            {!sourceName && (
              <p className="question-source-name">
                ファイルなしでも手入力できます。
              </p>
            )}
            <FloatingNotice
              message={busy ? 'CSVを読み込み中…' : notice}
              persistent={busy}
              onDismiss={() => setNotice('')}
            />
            {warnings.length > 0 && (
              <ul className="question-warnings">
                {warnings.map((warning, index) => (
                  <li key={index}>{warning}</li>
                ))}
              </ul>
            )}
            {candidates.length > 0 && (
              <>
                <label className="dialog-field">
                  取り込んだ問題
                  <select
                    value={current}
                    disabled={busy}
                    onChange={(event) => {
                      if (canDiscard())
                        load(
                          candidates[Number(event.target.value)],
                          Number(event.target.value),
                        );
                    }}
                  >
                    {candidates.map((q, index) => (
                      <option value={index} key={index}>
                        {index + 1}. {q.grade}級・
                        {formatEraYear(Number(q.year))}・問
                        {q.number}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="question-import-total">
                  <span>読み込んだ問題総数</span>
                  <strong>
                    {candidates.length}
                    <small>問</small>
                  </strong>
                  <p>
                    いま {current + 1} 問目 ／ 内容確認済み {confirmed.length}{' '}
                    問
                  </p>
                </div>
              </>
            )}
            <Button
              type="button"
              disabled={busy}
              onClick={() => {
                if (canDiscard()) {
                  confirmedImages.current.clear();
                  setConfirmed([]);
                  load(emptyQuestion(), 0);
                  setCandidates([]);
                  setSourceName('');
                  setWarnings([]);
                  setNotice('');
                  if (sourceRef.current) sourceRef.current.value = '';
                }
              }}
            >
              手入力で新しい問題
            </Button>
            <details className="question-csv-help">
              <summary>CSVの形式を見る</summary>
              <p>
                UTF-8。1行につき1空欄。同じ級・年度・元の問題番号の行を1問にまとめます。画面の問題番号は読み込み順に自動で仮採番します。
              </p>
              <p>必須列：grade, year, number, text, label, correct_answer</p>
              <p>
                任意列：alt_answers,
                choices（文字列のJSON配列）、explanation。正式テンプレートはAPI接続後に対応します。
              </p>
            </details>
            <div className="question-add-cheer">
              <LocalImage
                filename="mascot.png"
                alt="マスコット"
                className="question-add-mascot"
              />
              <p>
                問題を追加してくれてありがとう！
                <br />
                一問ずつ、内容を確認していこう。
              </p>
            </div>
          </aside>
          <form
            className="question-editor"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              const issues = validateQuestion(draft);
              setErrors(issues);
              if (issues.length) {
                setChecked(false);
                return;
              }
              if (candidates.length > 0) {
                setCandidates((prev) =>
                  prev.map((question, index) =>
                    index === current ? structuredClone(draft) : question,
                  ),
                );
                if (image) confirmedImages.current.set(current, image);
                else confirmedImages.current.delete(current);
                setConfirmed((prev) =>
                  prev.includes(current) ? prev : [...prev, current],
                );
                if (current + 1 < candidates.length) {
                  load(candidates[current + 1], current + 1);
                  setNotice(
                    `${current + 1}問目の内容を確認しました（未登録）。次の問題に切り替えました。`,
                  );
                  window.scrollTo({ top: 0 });
                  return;
                }
              }
              setChecked(true);
            }}
          >
            <section className="quiz-card">
              <div className="question-editor-heading">
                <h2>問題の情報</h2>
                {candidates.length > 0 && (
                  <p className="question-position" role="status">
                    全{candidates.length}問中、
                    <strong>{current + 1}問目</strong>
                  </p>
                )}
              </div>
              <div className="question-metadata">
                <label className="dialog-field">
                  級
                  <select
                    value={draft.grade}
                    onChange={(event) => edit({ grade: event.target.value })}
                  >
                    <option value="2">2級</option>
                    <option value="1">1級</option>
                  </select>
                </label>
                <label className="dialog-field">
                  年度（西暦）
                  <input
                    type="text"
                    inputMode="numeric"
                    value={draft.year}
                    maxLength={4}
                    placeholder="2025"
                    onChange={(event) => edit({ year: event.target.value })}
                  />
                </label>
                <label className="dialog-field">
                  問題番号（自動・仮）
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={draft.number}
                    readOnly
                    aria-describedby="question-number-help"
                  />
                </label>
                <label className="dialog-field">
                  分野
                  <select
                    value={draft.field}
                    onChange={(event) => edit({ field: event.target.value })}
                  >
                    <option value="">分野を選んでください</option>
                    {['土工', 'コンクリート', '施工管理', '法規'].map(
                      (field) => (
                        <option key={field} value={field}>
                          {field}
                        </option>
                      ),
                    )}
                  </select>
                  <small>候補はサンプルです。</small>
                </label>
              </div>
              <p id="question-number-help" className="chart-footnote">
                問題番号はこの読み込み内の順番です。既存問題と重複しない正式な採番はAPI接続時に対応します。級・年度はCSVから反映され、読み取り違いがあれば修正できます。
              </p>
              <label className="dialog-field">
                問題文
                <textarea
                  rows={6}
                  maxLength={10000}
                  value={draft.text}
                  placeholder="空欄は {{イ}}、{{ロ}} のように入力してください。"
                  onChange={(event) => edit({ text: event.target.value })}
                />
              </label>
            </section>
            <section className="quiz-card">
              <h2>
                図 <small>任意</small>
              </h2>
              <div className="question-file-box">
                図のファイルを選ぶ
                <FileInput
                  aria-label="図のファイル"
                  ref={imageRef}
                  accept="image/png,image/jpeg,image/webp"
                  fileNames={image ? [image.name] : []}
                  onRemoveFile={() => {
                    setImage(null);
                    setDirty(true);
                    setChecked(false);
                  }}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    if (
                      !['image/png', 'image/jpeg', 'image/webp'].includes(
                        file.type,
                      ) ||
                      file.size > 5 * 1024 * 1024
                    ) {
                      setNotice(
                        '図はPNG・JPEG・WebP、5MB以下を選んでください（仮上限）。',
                      );
                      event.target.value = '';
                      return;
                    }
                    setImage(file);
                    setDirty(true);
                    setChecked(false);
                  }}
                />
              </div>
              {image && (
                <img
                  ref={imagePreviewRef}
                  className="question-image-preview"
                  alt="登録予定の問題図"
                />
              )}
              <p className="chart-footnote">
                図は元のPDF・CSVとは別に選択してください。
              </p>
            </section>
            <section className="quiz-card">
              <h2>解答・解説</h2>
              <p>
                空欄ごとに入力してください。選択肢が空なら記入式になります。
              </p>
              {draft.blanks.map((blank, index) => (
                <fieldset className="question-blank-editor" key={index}>
                  <legend>空欄 {index + 1}</legend>
                  {(
                    [
                      'label',
                      'answer',
                      'alternatives',
                      'choices',
                      'explanation',
                    ] as const
                  ).map((key) => (
                    <label className="dialog-field" key={key}>
                      {
                        {
                          label: '空欄記号',
                          answer: '正答',
                          alternatives: '別解（任意・1行に1つ）',
                          choices: '選択肢（任意・1行に1つ）',
                          explanation: '解説（任意・後から追加できます）',
                        }[key]
                      }
                      {key === 'label' || key === 'answer' ? (
                        <input
                          type="text"
                          value={blank[key]}
                          maxLength={key === 'label' ? 10 : 500}
                          onChange={(event) =>
                            edit({
                              blanks: draft.blanks.map((b, i) =>
                                i === index
                                  ? { ...b, [key]: event.target.value }
                                  : b,
                              ),
                            })
                          }
                        />
                      ) : (
                        <textarea
                          rows={key === 'explanation' ? 4 : 3}
                          maxLength={5000}
                          value={blank[key]}
                          onChange={(event) =>
                            edit({
                              blanks: draft.blanks.map((b, i) =>
                                i === index
                                  ? { ...b, [key]: event.target.value }
                                  : b,
                              ),
                            })
                          }
                        />
                      )}
                    </label>
                  ))}
                  {draft.blanks.length > 1 && (
                    <Button
                      type="button"
                      onClick={() => {
                        if (window.confirm('この空欄の入力を削除しますか？'))
                          edit({
                            blanks: draft.blanks.filter((_, i) => i !== index),
                          });
                      }}
                    >
                      この空欄を削除
                    </Button>
                  )}
                </fieldset>
              ))}
              <Button
                type="button"
                onClick={() =>
                  edit({
                    blanks: [
                      ...draft.blanks,
                      {
                        ...emptyBlank(),
                        label:
                          ['イ', 'ロ', 'ハ', 'ニ', 'ホ', 'ヘ', 'ト'].find(
                            (label) =>
                              !draft.blanks.some((b) => b.label === label),
                          ) ?? `空欄${draft.blanks.length + 1}`,
                      },
                    ],
                  })
                }
              >
                ＋ 空欄を追加
              </Button>
            </section>
            {errors.length > 0 && (
              <Message as="div" tone="error" ref={errorRef} tabIndex={-1}>
                <strong>入力を確認してください。</strong>
                <ul>
                  {errors.map((error) => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
              </Message>
            )}
            <div className="question-editor-actions">
              <Button variant="primary" type="submit">
                この1問の内容を確定する（登録準備中）
              </Button>
              {candidates.length > 0 && (
                <Button
                  disabled={current + 1 >= candidates.length || busy}
                  type="button"
                  onClick={() => {
                    if (canDiscard())
                      load(candidates[current + 1], current + 1);
                  }}
                >
                  次の問題へ →
                </Button>
              )}
            </div>
            {checked && (
              <div
                className="question-confirmation quiz-card"
                ref={confirmRef}
                tabIndex={-1}
                role="status"
              >
                <h2>入力内容を確認できました</h2>
                <p>
                  {draft.grade}級・{formatEraYear(Number(draft.year))}・問
                  {draft.number}・{draft.field} ／ 空欄{draft.blanks.length}個
                </p>
                <p>
                  まだ登録されていません。API接続後に1問ずつ保存できるようになります。
                </p>
              </div>
            )}
          </form>
        </div>
      </main>
    </div>
  );
}

export default function A04QuestionAddPage(props: {
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
  live?: boolean;
  onManageDetails?: () => void;
  onEditMode?: () => void;
  location?: string;
}) {
  return props.live ? (
    <PairedQuestionAddPage
      onManageDetails={props.onManageDetails}
      onHome={props.onHome}
      onMyPage={props.onMyPage}
      onExit={props.onExit}
      location={props.location}
    />
  ) : (
    <PreviewQuestionAddPage
      onHome={props.onHome}
      onMyPage={props.onMyPage}
      onExit={props.onExit}
    />
  );
}
