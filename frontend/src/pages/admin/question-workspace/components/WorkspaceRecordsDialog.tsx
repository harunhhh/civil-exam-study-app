import ClassificationFilter from '../../../../components/ClassificationFilter';
import FilterSelect from '../../../../components/FilterSelect';
import { groupFilterYears } from '../../../../components/filterOptions';
import { ImportQuestionPreview } from '../../ImportImageTools';
import {
  WorkspaceButton,
  WorkspaceField,
  WorkspaceInput,
} from './WorkspaceControls';
import WorkspaceDialogHeader from './WorkspaceDialogHeader';

import { ALL, filterValue, firstPeriods } from '../../../../api/questionSearch';
import { formatEraYear } from '../../../../utils/era';
import { preparePreview, recordYearChoices } from '../workspaceModel';
import type { WorkspaceController } from '../workspaceTypes';
import WorkspaceFirstRecordRow from './WorkspaceFirstRecordRow';
import WorkspaceRecordActions from './WorkspaceRecordActions';
import WorkspaceSecondRecordRow from './WorkspaceSecondRecordRow';
import WorkspaceSingleRecordAction from './WorkspaceSingleRecordAction';

export default function WorkspaceRecordsDialog({
  workspace,
}: {
  workspace: Pick<
    WorkspaceController,
    | 'addRecordsToTabs'
    | 'busy'
    | 'candidateFromFirstExam'
    | 'data'
    | 'firstExamPreview'
    | 'firstExamRecords'
    | 'gallery'
    | 'hasRecordFilter'
    | 'matchesFirstExam'
    | 'matchesRecord'
    | 'metadata'
    | 'metadataError'
    | 'openFilteredRecords'
    | 'openFirstExamRecord'
    | 'openRecord'
    | 'openSelectedRecords'
    | 'recordBulkError'
    | 'recordExamType'
    | 'recordExplanation'
    | 'recordField'
    | 'recordGrade'
    | 'recordPeriod'
    | 'recordPeriods'
    | 'recordPreview'
    | 'recordQuery'
    | 'recordSubfield'
    | 'recordView'
    | 'recordYear'
    | 'records'
    | 'recordsDialog'
    | 'registrationDate'
    | 'restoreRecord'
    | 'removePurgedRecord'
    | 'selectedRecords'
    | 'setFirstExamPreview'
    | 'setRecordExamType'
    | 'setRecordExplanation'
    | 'setRecordField'
    | 'setRecordGrade'
    | 'setRecordPeriod'
    | 'setRecordPreview'
    | 'setRecordQuery'
    | 'setRecordSubfield'
    | 'setRecordYear'
    | 'setSelectedRecords'
    | 'toggleRecord'
  >;
}) {
  const {
    busy,
    candidateFromFirstExam,
    data,
    firstExamPreview,
    firstExamRecords,
    gallery,
    hasRecordFilter,
    matchesFirstExam,
    matchesRecord,
    metadata,
    metadataError,
    recordBulkError,
    recordExamType,
    recordExplanation,
    recordField,
    recordGrade,
    recordPeriod,
    recordPeriods,
    recordPreview,
    recordQuery,
    recordSubfield,
    recordView,
    recordYear,
    records,
    recordsDialog,
    restoreRecord,
    setRecordExamType,
    setRecordExplanation,
    setRecordField,
    setRecordGrade,
    setRecordPeriod,
    setRecordPreview,
    setRecordQuery,
    setRecordSubfield,
    setRecordYear,
  } = workspace;
  // 年度は、選んでいる試験種別・級・区分に問題がある年度だけを出す（R07）
  const yearsFor = (examType: string, grade: string, period: string) =>
    recordYearChoices(
      records,
      firstExamRecords,
      filterValue(examType),
      filterValue(grade),
      filterValue(period),
    );
  const yearChoices = yearsFor(recordExamType, recordGrade, recordPeriod);
  // 条件を変えて、選んでいた年度に問題がなくなったら「すべての年度」に戻す
  const keepYear = (examType: string, grade: string, period: string) => {
    const year = filterValue(recordYear);
    if (year && !yearsFor(examType, grade, period).includes(Number(year)))
      setRecordYear(ALL);
  };

  return (
    <dialog
      ref={recordsDialog}
      className="paired-files-dialog workspace-records-dialog"
      aria-labelledby="workspace-records-title"
    >
      <WorkspaceDialogHeader
        titleId="workspace-records-title"
        title={
          <>{recordView === 'deleted' ? '削除済み一覧' : '編集する問題'}</>
        }
        closeLabel="一覧を閉じる"
        onClose={() => recordsDialog.current?.close()}
      />
      <WorkspaceField as="label">
        <span className="visually-hidden">級・年度・番号・問題文で検索</span>
        <WorkspaceInput
          type="search"
          placeholder="級・年度・番号・問題文で検索"
          value={recordQuery}
          onChange={(event) => setRecordQuery(event.target.value)}
        />
      </WorkspaceField>
      <div className="import-metadata-grid">
        <FilterSelect
          label="試験種別"
          ariaLabel="試験種別で絞り込み"
          value={recordExamType}
          onChange={(next) => {
            setRecordExamType(next);
            const period = next === 'first' ? recordPeriod : '';
            if (next !== 'first') setRecordPeriod('');
            keepYear(next, recordGrade, period);
          }}
          options={[
            { value: '', label: 'ーーー' },
            { value: ALL, label: '1次・2次' },
            { value: 'second', label: '2次試験（記述・穴埋め）' },
            { value: 'first', label: '1次試験（4択問題）' },
          ]}
        />
        <FilterSelect
          label="区分"
          ariaLabel="1次の区分で絞り込み"
          value={recordPeriod}
          disabled={recordExamType !== 'first'}
          disabledReason="試験種別で「1次試験」を選ぶと選べます"
          onChange={(next) => {
            setRecordPeriod(next);
            keepYear(recordExamType, recordGrade, next);
          }}
          options={[
            { value: '', label: 'ーーー' },
            { value: ALL, label: 'すべての区分' },
            ...recordPeriods.map((value) => ({ value, label: value })),
          ]}
        />
        <FilterSelect
          label="級"
          ariaLabel="級で絞り込み"
          value={recordGrade}
          onChange={(next) => {
            setRecordGrade(next);
            const grade = filterValue(next);
            const resetPeriod = Boolean(
              grade &&
              filterValue(recordPeriod) &&
              !firstPeriods(grade).includes(recordPeriod),
            );
            if (resetPeriod) setRecordPeriod('');
            keepYear(recordExamType, next, resetPeriod ? '' : recordPeriod);
          }}
          options={[
            { value: '', label: 'ーーー' },
            { value: ALL, label: 'すべての級' },
            { value: '1', label: '1級' },
            { value: '2', label: '2級' },
          ]}
        />
        <FilterSelect
          label="年度"
          ariaLabel="年度で絞り込み"
          value={recordYear}
          onChange={setRecordYear}
          options={[
            { value: '', label: 'ーーー' },
            { value: ALL, label: 'すべての年度' },
          ]}
          groups={groupFilterYears(yearChoices)}
          searchLabel="年度・西暦で検索"
        />
        <ClassificationFilter
          fields={metadata.fields}
          subfields={metadata.subfields}
          value={{ field: recordField, subfield: recordSubfield }}
          disabled={Boolean(busy) || Boolean(metadataError)}
          onChange={(value) => {
            setRecordField(value.field);
            setRecordSubfield(value.subfield);
          }}
        />
        <FilterSelect
          label="解説"
          ariaLabel="解説で絞り込み"
          value={recordExplanation}
          onChange={setRecordExplanation}
          options={[
            { value: '', label: 'ーーー' },
            { value: ALL, label: 'すべて' },
            { value: 'yes', label: '解説あり' },
            { value: 'no', label: '解説なし' },
          ]}
        />
      </div>
      <p>
        {!hasRecordFilter
          ? '絞り込み条件（キーワード、試験種別、級、年度など）を指定してください。'
          : `${records.filter(matchesRecord).length + firstExamRecords.filter(matchesFirstExam).length}件（1次: ${firstExamRecords.filter(matchesFirstExam).length}件、2次: ${records.filter(matchesRecord).length}件）`}
      </p>
      {recordView === 'active' && hasRecordFilter && (
        <WorkspaceRecordActions workspace={workspace} />
      )}
      {recordBulkError && <p role="alert">{recordBulkError}</p>}
      <div className="workspace-records-columns">
        <div className="workspace-records-list">
          {!hasRecordFilter && (
            <div
              className="workspace-records-empty-hint"
              style={{
                padding: '2.5rem 1rem',
                textAlign: 'center',
                color: '#64748b',
                gridColumn: '1 / -1',
              }}
            >
              <p style={{ margin: 0, fontSize: '0.95rem', lineHeight: '1.6' }}>
                絞り込み条件（キーワード、試験種別、級、年度など）を指定すると、該当する問題が表示されます。
              </p>
            </div>
          )}
          {hasRecordFilter &&
            recordView === 'deleted' &&
            (data?.candidates ?? [])
              .filter(
                (row) =>
                  row.deleted &&
                  !row.expected_id &&
                  matchesRecord({
                    ...row.question,
                    blanks: row.question.blanks.map((blank) => ({
                      ...blank,
                      explanation: row.explanations[blank.label],
                    })),
                  }),
              )
              .map((row) => (
                <article key={row.key}>
                  <WorkspaceButton
                    type="button"
                    className="workspace-record-select"
                    aria-pressed={recordPreview?.key === row.key}
                    onClick={() => setRecordPreview(row)}
                  >
                    <span>
                      {row.question.grade}級・
                      {formatEraYear(row.question.year)}・問題
                      {row.question.number}（作業中・未登録）
                    </span>
                  </WorkspaceButton>
                  <WorkspaceButton
                    type="button"
                    variant="secondary"
                    disabled={Boolean(busy)}
                    onClick={() => void restoreRecord(row)}
                  >
                    復元
                  </WorkspaceButton>
                </article>
              ))}
          {hasRecordFilter &&
            firstExamRecords
              .filter(matchesFirstExam)
              .map((item) => (
                <WorkspaceFirstRecordRow
                  key={`first-${item.id}`}
                  workspace={workspace}
                  item={item}
                />
              ))}
          {hasRecordFilter &&
            records
              .filter(matchesRecord)
              .map((record) => (
                <WorkspaceSecondRecordRow
                  key={record.question_id}
                  workspace={workspace}
                  record={record}
                />
              ))}
          {hasRecordFilter &&
            !records.filter(matchesRecord).length &&
            !firstExamRecords.some(matchesFirstExam) &&
            !(
              recordView === 'deleted' &&
              data?.candidates.some((row) => row.deleted)
            ) && <p>対象の問題はありません。</p>}
        </div>
        <aside
          className="workspace-record-preview"
          aria-label="選択した問題のプレビュー"
        >
          {recordView === 'active' && (firstExamPreview || recordPreview) && (
            <WorkspaceSingleRecordAction workspace={workspace} />
          )}

          {firstExamPreview ? (
            <ImportQuestionPreview
              workspaceControls
              key={`first:${firstExamPreview.id}`}
              candidate={preparePreview(
                candidateFromFirstExam(firstExamPreview),
              )}
              gallery={gallery}
              inline
              onClose={() => {}}
            />
          ) : recordPreview ? (
            <ImportQuestionPreview
              workspaceControls
              key={recordPreview.key}
              candidate={preparePreview(recordPreview)}
              gallery={gallery}
              inline
              onClose={() => {}}
            />
          ) : (
            <p>左側の問題を選ぶと、ここにプレビューを表示します。</p>
          )}
        </aside>
      </div>
    </dialog>
  );
}
