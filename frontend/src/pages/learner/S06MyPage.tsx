import { useHistoryLeave } from '../../navigation/usePageRoute';
import LearningCharts from '../../components/LearningCharts';
import { useCallback, useEffect, useState } from 'react';
import StudyGoalEditor from './StudyGoalEditor';
import { usePreviewAccess } from '../../components/PreviewAccessContext';
import { getMyRecords } from '../../api/progress';
import { japanToday } from '../admin/examDatesPreview';
import type { PreviewRecord } from './mypagePreviewData';
import LearnerHeader from '../../components/LearnerHeader';
import LocalImage from '../../components/LocalImage';
import { formatEraYear } from '../../utils/era';
import { firstPeriods } from '../../api/questionSearch';
import {
  aggregatePreview,
  periodDates,
  previewToday,
  cheerMessage,
  previewRecords,
  sampleFields,
  sampleYears,
  fieldFilterGroups,
  fieldFilterLabel,
  fieldFilterValue,
} from './mypagePreviewData';
import { formatExamDate } from '../../utils/datetime.ts';
import {
  Field,
  FilterSelect,
  groupFilterYears,
  Input,
  Select,
} from '../../components/ui';
import StudyPeriodSummary from '../../components/StudyPeriodSummary';
import '../../styles/study-periods.css';

export default function S06MyPage({
  onHome,
  onExit,
  goal = '',
  onGoalChange = () => {},
  live = false,
}: {
  live?: boolean;
  onHome: () => void;
  onExit: () => void;
  goal?: string;
  onGoalChange?: (goal: string) => void;
}) {
  const { onAdmin, currentUser } = usePreviewAccess();
  const [goalStatus, setGoalStatus] = useState({ dirty: false, saving: false });
  const updateGoalStatus = useCallback(
    (dirty: boolean, saving: boolean) => setGoalStatus({ dirty, saving }),
    [],
  );
  useHistoryLeave(leave);
  function leave(action: () => void) {
    if (
      goalStatus.saving ||
      (goalStatus.dirty &&
        !window.confirm('中間目標の未保存の変更を破棄して移動しますか？'))
    )
      return;
    action();
  }
  const [examType, setExamType] = useState<'all' | 'second' | 'first'>('all');
  const [grade, setGrade] = useState(2);
  const days = 14;
  const today = live ? japanToday() : previewToday;
  const dates = periodDates(days, today);
  const [records, setRecords] = useState<PreviewRecord[]>([]);
  const [loading, setLoading] = useState(live);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!live) return;
    let active = true;
    getMyRecords(examType)
      .then((value) => {
        if (active) setRecords(value);
      })
      .catch((error: unknown) => {
        if (active)
          setError(
            error instanceof Error
              ? error.message
              : '学習記録を取得できませんでした。',
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [live, examType]);
  const years = live
    ? [...new Set(records.map((record) => record.year))].sort((a, b) => b - a)
    : sampleYears;
  const fields = live
    ? [...new Set(records.map((record) => record.field))]
    : sampleFields;
  const [year, setYear] = useState('all');
  const [period, setPeriod] = useState('all');
  const [field, setField] = useState('all');
  // 1次の区分は、1級は A・B、2級は 前期・後期（1級・2級のときは両方）
  const periods = grade
    ? firstPeriods(String(grade))
    : [...firstPeriods('1'), ...firstPeriods('2')];
  const stats = aggregatePreview(live ? records : previewRecords, {
    grade,
    startDate: dates[0],
    endDate: today,
    year: year === 'all' ? undefined : Number(year),
    period: period === 'all' ? undefined : period,
    ...fieldFilterValue(field),
  });
  const scopeLabel = `${examType === 'all' ? '1次・2次' : examType === 'first' ? '1次試験' : '2次試験'} / ${grade === 0 ? '1級・2級' : `${grade}級`} / ${year === 'all' ? 'すべての年度' : formatEraYear(Number(year))}${period === 'all' ? '' : ` / ${period}`} / ${fieldFilterLabel(field)}`;
  return (
    <div className="home-page">
      <a className="skip-link" href="#mypage-main">
        本文へ移動
      </a>
      <LearnerHeader
        activePage="mypage"
        onHome={() => leave(onHome)}
        onMyPage={() => window.scrollTo({ top: 0 })}
        onExit={() => leave(onExit)}
        onAdminNavigate={() => leave(onAdmin)}
      />
      <main id="mypage-main" className="home-content mypage-content">
        <div className="home-preview-note">
          {live ? (
            <>
              学習記録 <span>ログイン中のあなたの解答履歴です</span>
            </>
          ) : (
            <>
              開発用プレビュー <span>グラフ・件数はすべてサンプルです</span>
            </>
          )}
        </div>
        <div className="mypage-title-row">
          <div>
            <p className="home-eyebrow">積み重ねた学びを、次の一歩へ。</p>
            <h1 data-page-title tabIndex={-1}>
              マイページ
            </h1>
            <p>土木施工管理技士の学習記録</p>
          </div>
          <button
            type="button"
            className="mypage-back"
            onClick={() => leave(onHome)}
          >
            ← ホームへ
          </button>
        </div>
        {live && (
          <p>
            <a
              className="ui-button ui-button--secondary mypage-written-link"
              href="/written-review"
            >
              記述の振り返り（短文記述・経験記述の答えを見直す）→
            </a>
          </p>
        )}
        <section className="goal-panel" aria-labelledby="goal-title">
          <div>
            <h2 id="goal-title">
              中間目標 <small>任意</small>
            </h2>
            <p>ひとこと目標を書いても、空欄でも大丈夫です。</p>
          </div>
          {live ? (
            <StudyGoalEditor
              key={currentUser?.id}
              onStateChange={updateGoalStatus}
            />
          ) : (
            <div className="goal-editor">
              <label className="visually-hidden" htmlFor="study-goal">
                中間目標を入力
              </label>
              <Input
                type="text"
                id="study-goal"
                maxLength={80}
                value={goal}
                onChange={(event) =>
                  onGoalChange(event.target.value.slice(0, 80))
                }
                placeholder="例：今週は土工の苦手な問題を復習する"
                aria-describedby="goal-help"
              />
              <div className="goal-helper">
                <small id="goal-help">
                  このプレビュー中のみ保持します。再読み込み・ログアウトで消えます。
                </small>
                <span>{goal.length}/80</span>
              </div>
            </div>
          )}
        </section>
        <section className="mypage-records" aria-labelledby="records-title">
          <div className="mypage-record-heading">
            <h2 id="records-title">学習の記録</h2>
            {!live && <span className="sample-badge">サンプルデータ</span>}
          </div>
          <div className="record-filters">
            <Field as="div">
              試験種別
              <Select
                label="試験種別"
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
            </Field>
            <Field as="div">
              級
              <Select
                label="級"
                value={grade}
                onValueChange={(value) => {
                  const next = Number(value);
                  setGrade(next);
                  // 選んでいた区分がその級にないときは、すべての区分に戻す
                  if (next && !firstPeriods(String(next)).includes(period))
                    setPeriod('all');
                }}
              >
                <option value={2}>2級</option>
                <option value={1}>1級</option>
                <option value={0}>1級・2級</option>
              </Select>
            </Field>
            <Field as="div">
              区分
              {/* 区分は1次だけにあるので、試験種別で1次を選んだときだけ選べる */}
              <div
                title={
                  examType === 'first'
                    ? undefined
                    : '試験種別で「1次試験」を選ぶと選べます'
                }
              >
                <Select
                  label="区分"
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
              </div>
            </Field>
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
              groups={fieldFilterGroups(fields, live ? records : [])}
              searchLabel="分野・小分類の名前で検索"
              emptyLabel="条件に合う分野はありません。"
            />
          </div>
          <p className="aggregate-caption" role="status">
            表示中：{scopeLabel}・最近{days}日 ／ 解答 {stats.answered}回・正答{' '}
            {stats.correct}回・不正答 {stats.incorrect}回
          </p>
          {loading ? (
            <p role="status">学習記録を読み込んでいます…</p>
          ) : error ? (
            <p role="alert">{error}</p>
          ) : (
            <LearningCharts
              stats={stats}
              dates={dates}
              live={live}
              examType={examType}
            />
          )}
        </section>
        {live && <StudyPeriodSummary />}
        <section className="mypage-cheer" aria-label="マスコットからの応援">
          <LocalImage
            filename="mascot.png"
            alt="マスコット"
            className="mypage-mascot"
          />
          <div>
            <p className="home-eyebrow">マスコットと、次の一歩へ。</p>
            <p className="cheer-message" role="status">
              {cheerMessage(stats.rate, stats.answered)}
            </p>
            <small>
              選択中の集計範囲の正答率に合わせた応援です。
              {!live && '現在はサンプルデータです。'}
            </small>
          </div>
        </section>
        <p className="preview-date-note">
          {live ? '基準日' : 'サンプルデータの基準日'}：{formatExamDate(today)}
          （最近{days}
          日を表示）
        </p>
      </main>
      <footer className="home-footer">
        <span>〇〇建設株式会社</span>
        <span>施工管理技士 学習アプリ</span>
      </footer>
    </div>
  );
}
