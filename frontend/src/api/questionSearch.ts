import { api } from './client.ts';
import type { WorkspaceRecord } from './importWorkspace';
import type { ClassificationValue } from '../components/classificationFilterModel';

export type QuestionFilter = {
  stage: '1' | '2' | 'all';
  grade?: string;
  year?: string;
  fieldId?: string;
  subfieldId?: string;
  /** 大分類が決まっていない問題だけ */
  noField?: boolean;
  /** 小分類が決まっていない問題だけ */
  noSubfield?: boolean;
  explanation?: '' | 'yes' | 'no';
  /** 1次の区分（DB の値。1級は A・B、2級は 前期・後期） */
  period?: string;
  keyword?: string;
  questionTypes?: string[];
  ids?: number[];
};

export type RecordYears = Record<
  'first' | 'second',
  Record<'1' | '2', number[]>
>;

/**
 * 絞り込みの選択欄の値。'' は「ーーー」（選択なし）、
 * ALL は「すべての〇〇」（選んだうえで絞り込まない）。
 */
export const ALL = 'all';
export const filterValue = (value: string) => (value === ALL ? '' : value);
export const explanationValue = (value: string) =>
  value === 'yes' || value === 'no' ? value : '';
/** 1次の区分の選択肢。1級は問題A・B、2級は前期・後期。 */
export const firstPeriods = (grade: string) =>
  grade === '1' ? ['A', 'B'] : ['前期', '後期'];

/**
 * 分類メニュー（ClassificationFilter）の値を検索の条件にする。
 * '' は選択なし、'all' はすべて、'unclassified' は未設定。
 */
export function classificationConditions(
  value: ClassificationValue,
): Pick<QuestionFilter, 'fieldId' | 'subfieldId' | 'noField' | 'noSubfield'> {
  if (value.field === 'unclassified') return { noField: true };
  const fieldId = filterValue(value.field);
  if (value.subfield === 'unclassified') return { fieldId, noSubfield: true };
  return {
    fieldId,
    subfieldId: value.subfield === 'all' ? '' : value.subfield,
  };
}

/** 問題を選ぶ画面で、条件に合う問題だけをサーバーから読む。 */
export function questionQuery(filter: QuestionFilter, page: number) {
  const params = new URLSearchParams({ page: String(page) });
  if (filter.grade) params.set('grade', filter.grade);
  if (filter.year) params.set('year', filter.year);
  if (filter.fieldId) params.set('field_id', filter.fieldId);
  if (filter.subfieldId) params.set('subfield_id', filter.subfieldId);
  if (filter.noField) params.set('no_field', 'true');
  if (filter.noSubfield) params.set('no_subfield', 'true');
  if (filter.stage === '1' && filter.period)
    params.set('period', filter.period);
  if (filter.explanation)
    params.set('has_explanation', String(filter.explanation === 'yes'));
  if (filter.keyword?.trim()) params.set('q', filter.keyword.trim());
  for (const type of filter.questionTypes ?? [])
    params.append('question_type', type);
  for (const id of filter.ids ?? []) params.append('ids', String(id));
  if (filter.stage === '2') params.set('per_page', '100');
  return params.toString();
}

export async function searchQuestions(
  filter: QuestionFilter,
): Promise<WorkspaceRecord[]> {
  if (filter.stage === 'all') {
    const rows = await Promise.all([
      searchQuestions({ ...filter, stage: '1', questionTypes: undefined }),
      searchQuestions({ ...filter, stage: '2', period: undefined }),
    ]);
    return rows.flat();
  }
  const items: WorkspaceRecord[] = [];
  for (let page = 1; ; page++) {
    if (filter.stage === '1') {
      const result = await api<{ items: WorkspaceRecord[]; has_more: boolean }>(
        `/admin/mock-exams/first-question-sources?${questionQuery(filter, page)}`,
      );
      items.push(...result.items);
      if (!result.has_more || !result.items.length) return items;
    } else {
      const result = await api<{ items: WorkspaceRecord[]; total: number }>(
        `/admin/import-workspace/records?${questionQuery(filter, page)}`,
      );
      items.push(...result.items);
      if (items.length >= result.total || !result.items.length) return items;
    }
  }
}

/** 選択済みの問題を、IDを指定して読む（100件ずつ）。 */
export async function getQuestionsByIds(stage: '1' | '2', ids: number[]) {
  const items: WorkspaceRecord[] = [];
  const unique = [...new Set(ids)];
  for (let start = 0; start < unique.length; start += 100)
    items.push(
      ...(await searchQuestions({
        stage,
        ids: unique.slice(start, start + 100),
      })),
    );
  return items;
}

export const getRecordYears = () =>
  api<RecordYears>('/admin/import-workspace/record-years');
