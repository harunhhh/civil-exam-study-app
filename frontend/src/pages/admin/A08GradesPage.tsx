import { useEffect, useState } from 'react';
import { getGradeRecords, type GradeData } from '../../api/progress';
import LearnerHeader from '../../components/LearnerHeader';
import LearningCharts from '../../components/LearningCharts';
import LocalImage from '../../components/LocalImage';
import { formatEraYear } from '../../utils/era';
import { firstPeriods } from '../../api/questionSearch';
import { usePreviewAccess } from '../../components/PreviewAccessContext';
import { sampleUsers } from './userManagementPreview';
import {
  aggregatePreview,
  periodDates,
  previewToday,
  sampleFields,
  sampleYears,
  fieldFilterGroups,
  fieldFilterLabel,
  fieldFilterValue,
} from '../learner/mypagePreviewData';
import { formatExamDate } from '../../utils/datetime.ts';
import {
  Button,
  Field,
  FilterSelect,
  Select,
  groupFilterYears,
} from '../../components/ui';
import { adminPreviewRecords } from './adminGradesPreview';
import AdminAnswerHistory from './AdminAnswerHistory';
import ExamDateGrades from './ExamDateGrades';
import StudyPeriodGrades from './StudyPeriodGrades';
import '../../styles/study-periods.css';
import GradeUserPicker from './GradeUserPicker';
import { describeGradeSelection } from './gradeUserSelection';
import '../../styles/admin-grades.css';
export default function A08GradesPage({
  onHome,
  onMyPage,
  onExit,
  live = false,
}: {
  live?: boolean;
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
}) {
  const { onAdmin } = usePreviewAccess();
  const [data, setData] = useState<GradeData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(live);
  const [examType, setExamType] = useState<'all' | 'second' | 'first'>('all');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!live) return;
    let active = true;
    getGradeRecords(examType)
      .then((value) => {
        if (active) {
          setData(value);
          setError('');
        }
      })
      .catch((error: unknown) => {
        if (active)
          setError(
            error instanceof Error
              ? error.message
              : '成績を取得できませんでした。',
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [live, reload, examType]);
  const users = live
    ? (data?.users ?? []).map((user) => ({
        id: user.user_id,
        name: user.name,
        loginId: user.email,
        role: user.role,
        targetGrade: user.target_grade,
        isStudying: user.is_studying,
        deletedAt: null,
      }))
    : sampleUsers;
  const today = live ? (data?.today ?? previewToday) : previewToday;
  const years = live
    ? [...new Set(data?.records.map((row) => row.year) ?? [])].sort(
        (a, b) => b - a,
      )
    : sampleYears;
  const fields = live
    ? [...new Set(data?.records.map((row) => row.field) ?? [])]
    : sampleFields;
  const [scope, setScope] = useState<'all' | 'individual'>('all');
  // 一覧から選んだユーザ（複数可）と、記述問題の答えを見る1人（F23・F24）
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [historyId, setHistoryId] = useState<number | null>(null);
  // 管理者の学習記録を、全体の集計とユーザの一覧から外す
  const [excludeAdmins, setExcludeAdmins] = useState(false);
  // 学習中（試験を受けることが決まっている人）だけにする（F20）
  const [studyingOnly, setStudyingOnly] = useState(false);
  const [grade, setGrade] = useState(0);
  const [year, setYear] = useState('all');
  const [period, setPeriod] = useState('all');
  const [field, setField] = useState('all');
  // 1次の区分は、1級は A・B、2級は 前期・後期（1級・2級のときは両方）
  const periods = grade
    ? firstPeriods(String(grade))
    : [...firstPeriods('1'), ...firstPeriods('2')];
  const activeUsers = users.filter(
    (user) =>
      !user.deletedAt &&
      !(excludeAdmins && user.role === 'admin') &&
      !(studyingOnly && user.isStudying !== true),
  );
  const shownIds = new Set(activeUsers.map((user) => user.id));
  const chosenUsers = activeUsers.filter((user) =>
    selectedIds.includes(user.id),
  );
  const historyUser =
    chosenUsers.find((user) => user.id === historyId) ?? chosenUsers[0];
  const dates = periodDates(14, today);
  const filter = {
    grade,
    year: year === 'all' ? undefined : Number(year),
    period: period === 'all' ? undefined : period,
    ...fieldFilterValue(field),
    startDate: dates[0],
    endDate: today,
  };
  const records = live
    ? (data?.records ?? []).filter(
        (row) =>
          shownIds.has(row.user_id) &&
          (scope === 'all' || selectedIds.includes(row.user_id)),
      )
    : adminPreviewRecords.filter(
        (row) =>
          shownIds.has(row.userId) &&
          (scope === 'all' || selectedIds.includes(row.userId)),
      );
  const stats = aggregatePreview(records, filter);
  const target =
    scope === 'all'
      ? `${studyingOnly ? '学習中の' : ''}${excludeAdmins ? '管理者を除く' : ''}全ユーザ（${activeUsers.length}人）`
      : describeGradeSelection(selectedIds, activeUsers);
  return (
    <div className="home-page">
      <a className="skip-link" href="#grades-main">
        本文へ移動
      </a>
      <LearnerHeader
        activePage="admin"
        onHome={onHome}
        onMyPage={onMyPage}
        onExit={onExit}
      />
      <main className="home-content mypage-content" id="grades-main">
        <div className="home-preview-note">
          {live ? (
            <>
              成績確認{' '}
              <span>
                {excludeAdmins
                  ? '利用中の学習者の学習記録です（管理者を除外しています）。'
                  : '利用中の全ユーザ（管理者を含む）の学習記録です。'}
                {studyingOnly && '学習中の人だけを表示しています。'}
              </span>
            </>
          ) : (
            <>
              開発用プレビュー{' '}
              <span>ユーザ・学習記録・件数はサンプルです。</span>
            </>
          )}
        </div>
        <div className="mypage-title-row">
          <div>
            <p className="home-eyebrow">みんなの積み重ねを、次の支えに。</p>
            <h1 data-page-title tabIndex={-1}>
              成績確認
            </h1>
            <p>土木施工管理技士の学習状況</p>
          </div>
          <Button
            className="mypage-back"
            type="button"
            variant="secondary"
            onClick={onAdmin}
          >
            ← 管理者メニューへ
          </Button>
        </div>
        {loading && <p role="status">成績を読み込んでいます…</p>}
        {error && (
          <div role="alert">
            {error}
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setLoading(true);
                setReload((value) => value + 1);
              }}
            >
              再読み込み
            </Button>
          </div>
        )}
        <fieldset
          className="edit-content-fieldset"
          disabled={loading || Boolean(error)}
        >
          <legend className="visually-hidden">成績の対象と絞り込み</legend>
          <section
            className="quiz-card grade-scope-panel"
            aria-labelledby="grade-scope-title"
          >
            <h2 id="grade-scope-title">確認する対象</h2>
            <div className="grade-scope-row">
              <Field as="div" className="dialog-field">
                表示対象
                <Select
                  label="表示対象"
                  aria-label="表示対象"
                  value={scope}
                  onValueChange={(value) => {
                    setScope(value as 'all' | 'individual');
                    setSelectedIds([]);
                    setHistoryId(null);
                  }}
                >
                  <option value="all">全体（全ユーザ）</option>
                  <option value="individual">ユーザを選ぶ（複数可）</option>
                </Select>
              </Field>
              <label className="grade-exclude-admins">
                <input
                  type="checkbox"
                  checked={excludeAdmins}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    setExcludeAdmins(checked);
                    if (checked) {
                      // 選んでいた管理者は外す
                      const admins = new Set(
                        users
                          .filter((user) => user.role === 'admin')
                          .map((user) => user.id),
                      );
                      setSelectedIds((ids) =>
                        ids.filter((id) => !admins.has(id)),
                      );
                    }
                  }}
                />
                管理者を除外する
              </label>
              <label className="grade-exclude-admins">
                <input
                  type="checkbox"
                  checked={studyingOnly}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    setStudyingOnly(checked);
                    if (checked) {
                      // 学習中ではない人を選んでいたら外す
                      const studying = new Set(
                        users
                          .filter((user) => user.isStudying === true)
                          .map((user) => user.id),
                      );
                      setSelectedIds((ids) =>
                        ids.filter((id) => studying.has(id)),
                      );
                    }
                  }}
                />
                学習中の人だけにする
              </label>
            </div>
            {scope === 'individual' && (
              <GradeUserPicker
                users={activeUsers}
                selected={selectedIds}
                onChange={setSelectedIds}
              />
            )}
            <p className="grade-target" role="status">
              表示対象：{target}
            </p>
          </section>
          <section
            className="mypage-records"
            aria-labelledby="grade-records-title"
          >
            <div className="mypage-record-heading">
              <h2 id="grade-records-title">学習の記録</h2>
              {!live && <span className="sample-badge">サンプルデータ</span>}
            </div>
            <div className="record-filters">
              <label>
                試験種別
                <Select
                  label="試験種別"
                  aria-label="試験種別"
                  value={examType}
                  onValueChange={(value) => {
                    if (live) setLoading(true);
                    setYear('all');
                    setPeriod('all');
                    setField('all');
                    setExamType(value as 'all' | 'second' | 'first');
                  }}
                >
                  <option value="all">1次・2次</option>
                  <option value="second">2次試験（記述・穴埋め）</option>
                  <option value="first">1次試験（4択問題）</option>
                </Select>
              </label>
              <label>
                級
                <Select
                  label="級"
                  aria-label="級"
                  value={grade}
                  onValueChange={(value) => {
                    const next = Number(value);
                    setGrade(next);
                    // 選んでいた区分がその級にないときは、すべての区分に戻す
                    if (next && !firstPeriods(String(next)).includes(period))
                      setPeriod('all');
                  }}
                >
                  <option value={0}>1級・2級</option>
                  <option value={2}>2級</option>
                  <option value={1}>1級</option>
                </Select>
              </label>
              <label>
                区分
                {/* 区分は1次だけにあるので、試験種別で1次を選んだときだけ選べる */}
                <Select
                  label="区分"
                  aria-label="区分"
                  value={period}
                  disabled={examType !== 'first'}
                  onValueChange={setPeriod}
                >
                  <option value="all">すべての区分</option>
                  {periods.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </Select>
              </label>
              <FilterSelect
                label="問題の年度"
                value={year}
                onChange={setYear}
                options={[{ value: 'all', label: 'すべての年度' }]}
                groups={groupFilterYears([...years])}
                searchLabel="年度で検索"
                emptyLabel="条件に合う年度はありません。"
              />
              <FilterSelect
                label="分野"
                value={field}
                onChange={setField}
                options={[{ value: 'all', label: 'すべての分野' }]}
                groups={fieldFilterGroups(
                  fields,
                  live ? (data?.records ?? []) : [],
                )}
                searchLabel="分野・小分類の名前で検索"
                emptyLabel="条件に合う分野はありません。"
              />
            </div>
            {loading || error ? null : scope === 'individual' &&
              selectedIds.length === 0 ? (
              <p className="empty-records">
                「ユーザを選ぶ」を開いて、成績を確認するユーザを選んでください（複数人を選べます）。
              </p>
            ) : (
              <>
                <p className="aggregate-caption" role="status">
                  表示中：{target} ／{' '}
                  {examType === 'all'
                    ? '1次・2次'
                    : examType === 'first'
                      ? '1次試験'
                      : '2次試験'}
                  ・{grade === 0 ? '1級・2級' : `${grade}級`}・
                  {year === 'all'
                    ? 'すべての年度'
                    : formatEraYear(Number(year))}
                  {period === 'all' ? '' : `・${period}`}・
                  {fieldFilterLabel(field)} ／ 最近14日 ／ 解答 {stats.answered}
                  回・正答 {stats.correct}回・不正答 {stats.incorrect}回
                </p>
                <LearningCharts
                  stats={stats}
                  dates={dates}
                  live={live}
                  examType={examType}
                />
              </>
            )}
            <p className="chart-footnote">
              全体の正答率は、全ユーザの正答数を解答数で割った割合です。ユーザごとの正答率の平均ではありません。
            </p>
          </section>
        </fieldset>
        {live && !loading && !error && <StudyPeriodGrades />}
        {live &&
          !loading &&
          !error &&
          (scope === 'all' || selectedIds.length > 0) && (
            <ExamDateGrades
              userIds={
                scope === 'all'
                  ? shownIds
                  : new Set(selectedIds.filter((id) => shownIds.has(id)))
              }
              target={target}
              examType={examType}
            />
          )}
        {live && scope === 'individual' && historyUser && (
          <>
            {chosenUsers.length > 1 && (
              <Field as="div" className="dialog-field grade-history-user">
                記述問題の答えを見るユーザ
                <Select
                  label="記述問題の答えを見るユーザ"
                  aria-label="記述問題の答えを見るユーザ"
                  value={historyUser.id}
                  onValueChange={(value) => setHistoryId(Number(value))}
                >
                  {chosenUsers.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.name}（{user.loginId}）
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <AdminAnswerHistory
              key={historyUser.id}
              userId={historyUser.id}
              userName={historyUser.name}
              role={historyUser.role}
            />
          </>
        )}
        <section
          className="mypage-cheer"
          aria-label="マスコットからのメッセージ"
        >
          <LocalImage
            filename="mascot.png"
            alt="マスコット"
            className="mypage-mascot"
          />
          <div>
            <p className="home-eyebrow">
              マスコットと、みんなの学びを支えよう。
            </p>
            <p className="cheer-message">
              いつも見守ってくれてありがとう！取り組みの積み重ねを、次の応援につなげよう。
            </p>
          </div>
        </section>
        <p className="preview-date-note">
          {live ? '基準日' : 'サンプルデータの基準日'}：{formatExamDate(today)}
          （最近14日を表示）
        </p>
      </main>
    </div>
  );
}
