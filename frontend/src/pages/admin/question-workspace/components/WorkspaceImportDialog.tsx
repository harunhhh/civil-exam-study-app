import { WorkspaceButton } from './WorkspaceControls';
import WorkspaceDialogHeader from './WorkspaceDialogHeader';
import { Message } from '../../../../components/ui';

import type { WorkspaceController } from '../workspaceTypes';
import ImportFilePicker from './WorkspaceFilePicker';
import WorkspaceImageFilePicker from './WorkspaceImageFilePicker';

export default function WorkspaceImportDialog({
  workspace,
}: {
  workspace: Pick<
    WorkspaceController,
    | 'addImages'
    | 'answerFile'
    | 'answerPdfs'
    | 'busy'
    | 'csvChanged'
    | 'csvErrorDetails'
    | 'csvReceipt'
    | 'csvStatus'
    | 'data'
    | 'enterEditor'
    | 'error'
    | 'extract'
    | 'fileReadingChanged'
    | 'filesReading'
    | 'firstAnswerFile'
    | 'firstProblemPdfs'
    | 'gallery'
    | 'importDialog'
    | 'importExamStage'
    | 'loadCsv'
    | 'mode'
    | 'notice'
    | 'pdfChanged'
    | 'pdfReceipt'
    | 'pdfStatus'
    | 'problemPdfs'
    | 'questionFile'
    | 'setAnswerFile'
    | 'setAnswerPdfs'
    | 'setError'
    | 'setFirstAnswerFile'
    | 'setFirstProblemPdfs'
    | 'setImportExamStage'
    | 'setProblemPdfs'
    | 'setQuestionFile'
    | 'working'
  >;
}) {
  const {
    addImages,
    answerFile,
    answerPdfs,
    busy,
    csvChanged,
    csvErrorDetails,
    csvReceipt,
    csvStatus,
    data,
    enterEditor,
    error,
    extract,
    fileReadingChanged,
    filesReading,
    firstAnswerFile,
    firstProblemPdfs,
    gallery,
    importDialog,
    importExamStage,
    loadCsv,
    mode,
    notice,
    pdfChanged,
    pdfReceipt,
    pdfStatus,
    problemPdfs,
    questionFile,
    setAnswerFile,
    setAnswerPdfs,
    setError,
    setFirstAnswerFile,
    setFirstProblemPdfs,
    setImportExamStage,
    setProblemPdfs,
    setQuestionFile,
    working,
  } = workspace;

  return (
    <dialog
      ref={importDialog}
      className="paired-files-dialog"
      aria-labelledby="import-files-title"
      onCancel={(event) => {
        if (working.current || filesReading > 0) event.preventDefault();
      }}
    >
      <WorkspaceDialogHeader
        titleId="import-files-title"
        title={
          <>{mode === 'add' ? 'CSV・PDFの取り込み' : 'PDFから画像を取り込む'}</>
        }
        closeLabel="取り込み画面を閉じる"
        onClose={enterEditor}
      />
      {mode === 'add' && (
        <nav className="import-stage-nav" aria-label="試験種別の選択">
          <WorkspaceButton
            type="button"
            className={`import-stage-btn ${importExamStage === 'first' ? 'is-active' : ''}`}
            onClick={() => setImportExamStage('first')}
          >
            1次試験（四肢択一）
          </WorkspaceButton>
          <WorkspaceButton
            type="button"
            className={`import-stage-btn ${importExamStage === 'second' ? 'is-active' : ''}`}
            onClick={() => setImportExamStage('second')}
          >
            2次試験（記述・穴埋め）
          </WorkspaceButton>
        </nav>
      )}
      <p>
        {mode === 'add'
          ? importExamStage === 'first'
            ? '問題PDFと答えCSVを選択すると、問題文・選択肢の切り出し画像と正解番号・解説を一括で取り込みます。'
            : '問題・答えのCSVとPDFを選択します。CSV・PDFから問題と解答・画像を照合して取り込みます。'
          : '問題と解答のPDFから画像を抽出し、編集中の問題へ配置できます。'}
      </p>
      {mode === 'add' && importExamStage === 'first' ? (
        <fieldset
          className="edit-content-fieldset paired-files-first-exam"
          disabled={Boolean(busy)}
        >
          <legend className="visually-hidden">
            1次試験取り込みファイルの選択
          </legend>
          <section className="quiz-card">
            <h2>1次試験の取り込み（問題PDF ＋ 答えCSV）</h2>
            <p
              className={`import-receipt-banner ${
                (pdfReceipt && !pdfChanged) || (csvReceipt && !csvChanged)
                  ? 'is-done'
                  : ''
              }`}
            >
              {firstProblemPdfs.length
                ? `問題PDF：${firstProblemPdfs.map((f) => f.name).join(', ')}`
                : '問題PDFを選択してください'}
              {firstAnswerFile ? ` ／ 答えCSV：${firstAnswerFile.name}` : ''}
            </p>
            <div className="paired-first-exam-pickers">
              <ImportFilePicker
                label="問題PDF（問題文・選択肢画像の自動切り出し）"
                accept=".pdf"
                onInvalid={setError}
                onReadingChange={fileReadingChanged}
                multiple
                files={firstProblemPdfs}
                onSelect={setFirstProblemPdfs}
              />
              <ImportFilePicker
                label="答えCSV（正解番号・解説の自動登録）"
                accept=".csv"
                onInvalid={setError}
                onReadingChange={fileReadingChanged}
                files={firstAnswerFile ? [firstAnswerFile] : []}
                onSelect={(files) => setFirstAnswerFile(files[0] ?? null)}
              />
            </div>
            <WorkspaceButton
              type="button"
              variant="primary"
              disabled={
                (!firstProblemPdfs.length && !firstAnswerFile) ||
                filesReading > 0
              }
              onClick={() => {
                if (firstProblemPdfs.length) {
                  void extract(firstProblemPdfs, firstAnswerFile);
                } else if (firstAnswerFile) {
                  void loadCsv(firstAnswerFile);
                }
              }}
            >
              1次試験の問題と解答を取り込む
            </WorkspaceButton>
            {csvErrorDetails && (
              <details className="import-csv-error-details">
                <summary>CSVエラーの行ごとの詳細</summary>
                <pre>{csvErrorDetails}</pre>
              </details>
            )}
            <p className="chart-footnote">
              問題PDFから問題文および選択肢(1)〜(4)の画像を自動分割して切り出します。答えCSV（問題番号,
              正答番号, 解説）を指定すると自動で正解が紐づきます。
            </p>
          </section>
        </fieldset>
      ) : (
        <fieldset
          className={`edit-content-fieldset paired-files-grid ${mode === 'edit' ? 'is-edit-mode' : ''}`}
          disabled={Boolean(busy)}
        >
          <legend className="visually-hidden">取り込みファイルの選択</legend>
          {mode === 'add' && (
            <section className="quiz-card">
              <h2>1. 問題CSVと答えCSV</h2>
              <p
                className={`import-receipt-banner ${csvReceipt && !csvChanged ? 'is-done' : ''}`}
              >
                {csvStatus}
                {csvReceipt && (
                  <small>
                    最後の読込：{csvReceipt.total}問中 {csvReceipt.count}
                    問・対象外{csvReceipt.skipped}問
                  </small>
                )}
              </p>
              <ImportFilePicker
                label="問題CSV"
                accept=".csv"
                onInvalid={setError}
                onReadingChange={fileReadingChanged}
                files={questionFile ? [questionFile] : []}
                onSelect={(files) => setQuestionFile(files[0] ?? null)}
              />
              <ImportFilePicker
                label="答えCSV"
                accept=".csv"
                onInvalid={setError}
                onReadingChange={fileReadingChanged}
                files={answerFile ? [answerFile] : []}
                onSelect={(files) => setAnswerFile(files[0] ?? null)}
              />
              <WorkspaceButton
                type="button"
                variant="primary"
                disabled={(!questionFile && !answerFile) || filesReading > 0}
                onClick={() => void loadCsv()}
              >
                問題と解答を照合
              </WorkspaceButton>
              {csvErrorDetails && (
                <details className="import-csv-error-details">
                  <summary>CSVエラーの行ごとの詳細</summary>
                  <pre>{csvErrorDetails}</pre>
                </details>
              )}

              <p className="chart-footnote">
                1次試験（4択問題）・2次試験（記述・穴埋め）を自動判別し、級・年度・問題番号で照合します。各10MB以内。
              </p>
            </section>
          )}
          <section className="quiz-card">
            <h2>2. 問題・解答PDFの画像</h2>
            <p
              className={`import-receipt-banner ${pdfReceipt && !pdfChanged ? 'is-done' : ''}`}
            >
              {pdfStatus}
              {pdfReceipt && (
                <small>
                  最後の抽出：問題{pdfReceipt.problem.length}ファイル・解答
                  {pdfReceipt.answer.length}ファイル
                </small>
              )}
            </p>
            <ImportFilePicker
              label="問題PDF"
              accept=".pdf"
              onInvalid={setError}
              onReadingChange={fileReadingChanged}
              multiple
              files={problemPdfs}
              onSelect={setProblemPdfs}
            />
            <ImportFilePicker
              label="解答・解説PDF"
              accept=".pdf"
              onInvalid={setError}
              onReadingChange={fileReadingChanged}
              multiple
              files={answerPdfs}
              onSelect={setAnswerPdfs}
            />
            <WorkspaceButton
              type="button"
              variant="primary"
              disabled={
                (!problemPdfs.length && !answerPdfs.length) || filesReading > 0
              }
              onClick={() => void extract()}
            >
              選択したPDFから画像を取り出す
            </WorkspaceButton>
            <details>
              <summary>画像ファイルを直接追加</summary>
              <WorkspaceImageFilePicker
                label="画像ファイル"
                disabled={Boolean(busy)}
                onAdd={addImages}
              />
            </details>
            <p className="chart-footnote">
              PDFは合計8ファイル・20MB・100ページ以内。図表を抽出できない場合は画像ファイルを追加してください。
            </p>
          </section>
        </fieldset>
      )}
      <div className="paired-files-footer">
        <div>
          {error ? (
            <Message tone="error">{error}</Message>
          ) : (
            <p role="status">
              {busy ||
                (filesReading > 0 ? '選択ファイルを保持しています…' : '') ||
                notice ||
                'ファイルを選び、それぞれの読み込みボタンを押してください。'}
            </p>
          )}
          <strong>
            現在：編集対象{data?.candidates.length ?? 0}問 ／ 画像一覧
            {gallery.length}枚
          </strong>
        </div>
        <WorkspaceButton
          type="button"
          variant="primary"
          disabled={Boolean(busy) || filesReading > 0}
          onClick={enterEditor}
        >
          {data?.candidates.length
            ? `問題の確認・編集へ（${data.candidates.length}問） →`
            : '取り込み画面を閉じる'}
        </WorkspaceButton>
      </div>
    </dialog>
  );
}
