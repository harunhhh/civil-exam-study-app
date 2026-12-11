import { resolveReport } from '../../api/questions';
import { reportDisplay } from './reportDisplay';
import FieldManagementPanel from './FieldManagementPanel';
import QuestionPreviewDialog from './QuestionPreviewDialog';
import LearnerHeader from '../../components/LearnerHeader';
import {
  AutoTextarea,
  Button,
  Field,
  FileInput,
  Message,
  Select,
} from '../../components/ui';
import FloatingNotice from '../../components/FloatingNotice';
import QuizDiagram from '../../components/QuizDiagram';
import LocalImage from '../../components/LocalImage';
import {
  canRestoreQuestion,
  deletedQuestionDate,
  hasMissingExplanation,
  cloneEditQuestion,
} from './questionEditPreview';
import '../../styles/question-add.css';
import '../../styles/question-edit.css';
import { formatEraYear } from '../../utils/era';
import { useQuestionEditPage } from './useQuestionEditPage';

export default function A03QuestionEditPage(
  props: Parameters<typeof useQuestionEditPage>[0],
) {
  const {
    activeReport,
    addField,
    busy,
    changeFilters,
    choose,
    deleteField,
    dirty,
    draft,
    edit,
    editBlank,
    errors,
    errorsRef,
    fields,
    filtered,
    filters,
    headingRef,
    imageRef,
    leave,
    live,
    loadError,
    loading,
    locked,
    next,
    notice,
    onAddMode,
    onAdmin,
    onExit,
    onHome,
    onMyPage,
    openReport,
    orderedFields,
    perform,
    position,
    previewQuestion,
    previewRef,
    questions,
    removeQuestion,
    renameField,
    reorderField,
    reportContent,
    reportId,
    reports,
    restoreQuestion,
    save,
    setFieldDirty,
    setLoading,
    setNotice,
    setPreviewQuestion,
    setReload,
    setReports,
    visible,
  } = useQuestionEditPage(props);

  return (
    <div className="home-page">
      <a className="skip-link" href="#question-edit-main">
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
        id="question-edit-main"
        className="home-content question-edit-content"
      >
        <div className="home-preview-note">
          {live ? (
            <>
              問題編集 <span>保存内容はDBに反映されます。</span>
            </>
          ) : (
            <>
              開発用プレビュー{' '}
              <span>問題・報告はサンプルです。編集はDBに保存されません。</span>
            </>
          )}
        </div>
        <div className="admin-title-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <h1 data-page-title tabIndex={-1} style={{ margin: 0 }}>
              問題管理
            </h1>
            <div style={{ display: 'flex', gap: '6px' }}>
              {onAddMode && (
                <Button
                  type="button"

                  style={{ padding: '6px 16px', fontSize: '0.95rem' }}
                  onClick={() => leave(onAddMode)}
                  title="CSV・PDF取り込み／問題追加画面へ切り替えます"
                >
                  問題追加
                </Button>
              )}
              <Button
                type="button"
                variant="primary"
                style={{ padding: '6px 16px', fontSize: '0.95rem' }}
              >
                問題編集
              </Button>
            </div>
          </div>
          <Button
            type="button"

            onClick={() => leave(onAdmin)}
          >
            ← 管理者メニューへ
          </Button>
        </div>
        {loading && <p role="status">問題・分野・報告を読み込んでいます…</p>}
        {busy && <p role="status">保存処理中です…</p>}
        {loadError && (
          <div role="alert">
            {loadError}
            <Button
              type="button"
              onClick={() => {
                setLoading(true);
                setReload((value) => value + 1);
              }}
            >
              再読み込み
            </Button>
          </div>
        )}
        <fieldset className="edit-content-fieldset" disabled={locked}>
          <legend className="visually-hidden">問題編集の操作</legend>
          <section
            className="quiz-card edit-filter-panel"
            aria-label="問題の絞り込み"
          >
            <Field as="div">
              一覧の種類
              <Select
                label="一覧の種類"
                disabled={locked}
                value={filters.deletedOnly ? 'deleted' : 'active'}
                onValueChange={(value) =>
                  changeFilters({
                    deletedOnly: value === 'deleted',
                  })
                }
              >
                <option value="active">利用中</option>
                <option value="deleted">削除済み</option>
              </Select>
            </Field>
            <Field as="div">
              級
              <Select
                label="級"
                disabled={locked}
                value={filters.grade}
                onValueChange={(grade) => changeFilters({ grade })}
              >
                <option value="all">すべての級</option>
                <option value="2">2級</option>
                <option value="1">1級</option>
              </Select>
            </Field>
            <Field as="div">
              年度
              <Select
                label="年度"
                disabled={locked}
                searchable
                value={filters.year}
                onValueChange={(year) => changeFilters({ year })}
              >
                <option value="all">すべての年度</option>
                <option value="past_3">過去3年分</option>
                <option value="past_5">過去5年分</option>
                {[...new Set(questions.map((q) => q.year))]
                  .sort()
                  .reverse()
                  .map((year) => (
                    <option key={year} value={year}>
                      {formatEraYear(Number(year))}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field as="div">
              分野
              <Select
                label="分野"
                disabled={locked}
                searchable
                value={filters.field}
                onValueChange={(field) => changeFilters({ field })}
              >
                <option value="all">すべての分野</option>
                {orderedFields.map((field) => (
                  <option key={field.id} value={field.name}>
                    {field.name}
                  </option>
                ))}
              </Select>
            </Field>
            <label className="edit-missing-toggle">
              <input
                type="checkbox"
                checked={filters.missingOnly}
                onChange={(event) =>
                  changeFilters({ missingOnly: event.target.checked })
                }
              />
              解説なしの問題だけ
            </label>
            <p>
              該当 {visible.length} / 全{' '}
              {
                questions.filter(
                  (question) =>
                    Boolean(question.deletedAt) === filters.deletedOnly,
                ).length
              }
              問
            </p>
          </section>
          <FieldManagementPanel
            live={live}
            fields={fields}
            questions={questions}
            onAdd={addField}
            onRename={renameField}
            onOrderSave={reorderField}
            onDelete={deleteField}
            onDirty={setFieldDirty}
          />
          <FloatingNotice message={notice} onDismiss={() => setNotice('')} />
          <div className="question-edit-layout">
            <aside className="edit-sidebar">
              <section className="quiz-card">
                <h2>報告一覧 {!live && <small>サンプル</small>}</h2>
                <p className="chart-footnote">
                  報告を選ぶと対象の問題を開きます。
                </p>
                <div className="edit-list">
                  {reports.map((report) => (
                    <button
                      type="button"
                      key={report.id}
                      aria-pressed={reportId === report.id}
                      onClick={() => openReport(report.id)}
                    >
                      <strong>{report.title}</strong>
                      <span className="edit-report-kind">
                        {reportDisplay(report.body).categories}
                      </span>
                      <span className="edit-report-snippet">
                        {reportDisplay(report.body).detail}
                      </span>
                      <small>
                        問題ID {report.questionId}・
                        {live
                          ? report.status === 'resolved'
                            ? '対応済み'
                            : '未対応'
                          : '未対応（サンプル）'}
                        {questions.find(
                          (question) => question.id === report.questionId,
                        )?.deletedAt && '・削除済みの問題'}
                      </small>
                    </button>
                  ))}
                </div>
              </section>
              <section className="quiz-card">
                <h2>{filters.deletedOnly ? '削除済みの問題' : '問題一覧'}</h2>
                <div className="edit-list">
                  {visible.map((question) => (
                    <button
                      type="button"
                      key={question.id}
                      aria-pressed={draft?.id === question.id}
                      onClick={() => choose(question)}
                    >
                      <strong>
                        {question.grade}級・
                        {formatEraYear(Number(question.year))}・問
                        {question.number}
                      </strong>
                      <span>{question.field}</span>
                      {question.deletedAt && (
                        <small>
                          削除：{deletedQuestionDate(question.deletedAt)}
                        </small>
                      )}
                      <small>
                        {hasMissingExplanation(question)
                          ? '解説未登録あり'
                          : '解説あり'}
                      </small>
                    </button>
                  ))}
                </div>
                {!filtered ? (
                  <p>
                    級・年度・分類などの条件を選ぶと、該当する問題が表示されます。
                  </p>
                ) : (
                  visible.length === 0 && (
                    <p>
                      条件に合う問題はありません。絞り込みを変更してください。
                    </p>
                  )
                )}
              </section>
              <div className="report-cheer">
                <LocalImage
                  filename="mascot.png"
                  alt="マスコット"
                  className="report-mascot"
                />
                <p>
                  いつも見直してくれてありがとう！みんなの学びを支えているね。
                </p>
              </div>
            </aside>
            <div className="question-editor edit-workspace">
              {draft ? (
                <form
                  noValidate
                  onSubmit={(event) => {
                    event.preventDefault();
                    save();
                  }}
                >
                  {draft.deletedAt && (
                    <div className="edit-deleted-message">
                      <strong>削除済みの問題</strong>
                      <p>
                        削除日時：{deletedQuestionDate(draft.deletedAt)}
                        （日本時間）
                      </p>
                      <p>
                        内容は保持されています。編集するには先に復元してください。1年経過後はサーバー処理で完全削除されます。
                      </p>
                    </div>
                  )}
                  <fieldset
                    className="edit-content-fieldset"
                    disabled={Boolean(draft.deletedAt)}
                  >
                    <section className="quiz-card">
                      <div className="question-editor-heading">
                        <h2 ref={headingRef} tabIndex={-1}>
                          選択中の問題
                        </h2>
                        <span>
                          {position + 1} / {visible.length}問
                          {dirty ? '・編集中' : ''}
                        </span>
                      </div>
                      <p>
                        {draft.grade}級・{formatEraYear(Number(draft.year))}・問
                        {draft.number} ／ 問題ID {draft.id}
                      </p>
                      {activeReport && (
                        <div className="edit-report-detail">
                          <h3>{activeReport.title}</h3>
                          {reportContent && (
                            <>
                              <dl className="edit-report-meta">
                                <div>
                                  <dt>対応状況</dt>
                                  <dd>
                                    {activeReport.status === 'resolved'
                                      ? '対応済み'
                                      : '未対応'}
                                  </dd>
                                </div>
                                <div>
                                  <dt>報告項目</dt>
                                  <dd>{reportContent.categories}</dd>
                                </div>
                                {live && (
                                  <div>
                                    <dt>対象</dt>
                                    <dd>{reportContent.target}</dd>
                                  </div>
                                )}
                              </dl>
                              <h4>報告された内容</h4>
                              <p className="edit-report-body">
                                {reportContent.detail}
                              </p>
                            </>
                          )}
                          {!live && (
                            <p>
                              対象：空欄（
                              {
                                draft.blanks.find(
                                  (blank) => blank.id === activeReport.blankId,
                                )?.label
                              }
                              ）
                            </p>
                          )}
                          {live && activeReport.status !== 'resolved' && (
                            <Button
                              type="button"

                              disabled={dirty}
                              onClick={() => {
                                if (
                                  !window.confirm(
                                    'この報告を対応済みにしますか？',
                                  )
                                )
                                  return;
                                void perform(async () => {
                                  await resolveReport(activeReport.id);
                                  setReports((rows) =>
                                    rows.map((row) =>
                                      row.id === activeReport.id
                                        ? { ...row, status: 'resolved' }
                                        : row,
                                    ),
                                  );
                                  setNotice('報告を対応済みにしました。');
                                });
                              }}
                            >
                              対応済みにする
                            </Button>
                          )}
                        </div>
                      )}
                      <label className="dialog-field">
                        分野
                        <select
                          value={draft.fieldId}
                          onChange={(event) => {
                            const field = fields.find(
                              (row) => row.id === Number(event.target.value),
                            );
                            if (field)
                              edit({ fieldId: field.id, field: field.name });
                          }}
                        >
                          {orderedFields.map((field) => (
                            <option key={field.id} value={field.id}>
                              {field.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="dialog-field">
                        問題文
                        <AutoTextarea
                          unstyled
                          rows={6}
                          maxLength={10000}
                          value={draft.text}
                          onChange={(event) =>
                            edit({ text: event.target.value })
                          }
                        />
                        <small>
                          空欄は {'{{イ}}'}{' '}
                          のように記載します。既存の空欄記号に合わせてください。
                        </small>
                      </label>
                    </section>
                    <section className="quiz-card">
                      <h2>
                        図 <small>任意</small>
                      </h2>
                      {live && (
                        <p className="chart-footnote">
                          図のアップロード・差し替えは未接続です。既存の画像パスは保持して保存します。
                          {draft.imagePaths?.length
                            ? `登録済み：${draft.imagePaths.join('、')}`
                            : ''}
                        </p>
                      )}
                      {draft.diagram && <QuizDiagram />}
                      {draft.image && (
                        <img
                          ref={previewRef}
                          className="question-image-preview"
                          alt="差し替えた問題図"
                        />
                      )}
                      <div className="question-file-box">
                        図のファイルを選ぶ
                        <FileInput
                          aria-label="図のファイル"
                          disabled={live}
                          accept="image/png,image/jpeg,image/webp"
                          ref={imageRef}
                          fileNames={draft.image ? [draft.image.name] : []}
                          onRemoveFile={() =>
                            edit({ image: null, diagram: false })
                          }
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            if (!file) return;
                            if (
                              ![
                                'image/png',
                                'image/jpeg',
                                'image/webp',
                              ].includes(file.type) ||
                              file.size > 5 * 1024 * 1024
                            ) {
                              setNotice(
                                '図はPNG・JPEG・WebP、5MB以下を選んでください（仮上限）。',
                              );
                              event.target.value = '';
                              return;
                            }
                            edit({ image: file, diagram: false });
                          }}
                        />
                      </div>
                      {draft.diagram && (
                        <Button
                          type="button"
                          onClick={() => {
                            if (
                              window.confirm('この問題の図を取り消しますか？')
                            ) {
                              edit({ image: null, diagram: false });
                              if (imageRef.current) imageRef.current.value = '';
                            }
                          }}
                        >
                          図を取り消す
                        </Button>
                      )}
                    </section>
                    <section className="quiz-card">
                      <h2>正答・解説</h2>
                      {draft.blanks.map((blank) => (
                        <fieldset
                          className="question-blank-editor"
                          key={blank.id}
                        >
                          <legend>空欄（{blank.label}）</legend>
                          {(
                            [
                              'answer',
                              'alternatives',
                              'choices',
                              'explanation',
                            ] as const
                          ).map((key) => (
                            <label className="dialog-field" key={key}>
                              {
                                {
                                  answer: '正答',
                                  alternatives: '別解（任意・1行に1つ）',
                                  choices: '選択肢（任意・1行に1つ）',
                                  explanation: '解説（任意）',
                                }[key]
                              }
                              {key === 'answer' ? (
                                <input
                                  type="text"
                                  maxLength={500}
                                  value={blank.answer}
                                  onChange={(event) =>
                                    editBlank(blank.id, key, event.target.value)
                                  }
                                />
                              ) : (
                                <textarea
                                  rows={key === 'explanation' ? 5 : 3}
                                  maxLength={5000}
                                  value={blank[key]}
                                  placeholder={
                                    key === 'explanation'
                                      ? '解説がなければ空欄のままで保存できます。'
                                      : undefined
                                  }
                                  onChange={(event) =>
                                    editBlank(blank.id, key, event.target.value)
                                  }
                                />
                              )}
                            </label>
                          ))}
                        </fieldset>
                      ))}
                      <p className="chart-footnote">
                        空欄のIDを保持して編集します。選択肢が空なら記入式です。
                      </p>
                    </section>
                  </fieldset>
                  {errors.length > 0 && (
                    <Message
                      as="div"
                      tone="error"
                      ref={errorsRef}
                      tabIndex={-1}
                    >
                      <strong>入力を確認してください。</strong>
                      <ul>
                        {errors.map((error) => (
                          <li key={error}>{error}</li>
                        ))}
                      </ul>
                    </Message>
                  )}
                  <div className="question-editor-actions">
                    <Button
                      type="button"
                      onClick={() =>
                        setPreviewQuestion(cloneEditQuestion(draft))
                      }
                    >
                      プレビューを見る
                    </Button>
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={Boolean(draft.deletedAt)}
                    >
                      {live ? '保存' : '保存（プレビュー内のみ）'}
                    </Button>
                    <Button
                      type="button"
                      variant={draft.deletedAt ? 'secondary' : 'danger'}
                      disabled={
                        Boolean(draft.deletedAt) && !canRestoreQuestion(draft)
                      }
                      onClick={
                        draft.deletedAt ? restoreQuestion : removeQuestion
                      }
                    >
                      {draft.deletedAt ? '復元する' : '問題を削除する'}
                    </Button>
                    <Button
                      type="button"

                      disabled={!next}
                      onClick={() => {
                        if (next) choose(next);
                      }}
                    >
                      次の問題へ →
                    </Button>
                  </div>
                  <p className="chart-footnote">
                    {live
                      ? '問題と解説は別々のAPIで保存します。報告は保存後に対応済みにできます。登録済み解説の削除は未対応です。'
                      : '保存はこの画面内だけの一時反映です。報告の対応済み更新と実際の保存はAPI接続後に対応します。'}
                  </p>
                </form>
              ) : (
                <section className="quiz-card">
                  <h2>編集する問題がありません</h2>
                  <p>左の一覧や絞り込みから問題を選んでください。</p>
                </section>
              )}
            </div>
          </div>
        </fieldset>
      </main>
      {previewQuestion && (
        <QuestionPreviewDialog
          question={previewQuestion}
          onClose={() => setPreviewQuestion(null)}
        />
      )}
    </div>
  );
}
