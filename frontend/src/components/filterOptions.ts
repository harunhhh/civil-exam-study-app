import { formatEraYear } from '../utils/era.ts';
export type FilterOption = {
  value: string;
  label: string;
  /** 選んだあとに欄へ出す名前（省略時は label） */
  selectedLabel?: string;
};
export type FilterGroup = {
  key: string;
  label: string;
  options: FilterOption[];
};
export function groupFilterYears(years: number[]): FilterGroup[] {
  const sorted = [...new Set(years)]
    .filter((year) => Number.isInteger(year) && year > 0)
    .sort((a, b) => b - a);
  return [
    { key: 'reiwa', label: '令和', matches: (year: number) => year >= 2019 },
    {
      key: 'heisei',
      label: '平成',
      matches: (year: number) => year >= 1989 && year < 2019,
    },
    {
      key: 'other',
      label: 'その他の年度',
      matches: (year: number) => year < 1989,
    },
  ].flatMap((group) => {
    const options = sorted
      .filter(group.matches)
      .map((year) => ({ value: String(year), label: formatEraYear(year) }));
    return options.length
      ? [{ key: group.key, label: group.label, options }]
      : [];
  });
}
const normalize = (text: string) =>
  text.trim().normalize('NFKC').toLocaleLowerCase('ja');
export function filterOptionGroups(groups: FilterGroup[], query: string) {
  const term = normalize(query);
  return groups.flatMap((group) => {
    const options =
      !term || normalize(group.label).includes(term)
        ? group.options
        : group.options.filter((option) =>
            normalize(option.label).includes(term),
          );
    return options.length ? [{ ...group, options }] : [];
  });
}

// 分野（大分類）と小分類を1つの値で持つ。名前で絞り込む画面（ホーム・問題閲覧・成績）で使う。
// 値は「分野名」か「分野名::小分類」。小分類は、出題・閲覧では小分類ID、成績では小分類名。
const FIELD_SEPARATOR = '::';
export const fieldChoice = (field: string, subfield?: string) =>
  subfield ? `${field}${FIELD_SEPARATOR}${subfield}` : field;
export function parseFieldChoice(value: string) {
  const index = value.lastIndexOf(FIELD_SEPARATOR);
  return index < 0
    ? { field: value, subfield: '' }
    : {
        field: value.slice(0, index),
        subfield: value.slice(index + FIELD_SEPARATOR.length),
      };
}
/** 分野ごとに「〇〇すべて」と小分類を並べる。小分類は key（ID か名前）と表示名で渡す。 */
export function fieldChoiceGroups(
  fields: string[],
  subfields: { field: string; key: string; name: string }[],
): FilterGroup[] {
  return fields.map((field) => ({
    key: field,
    label: field,
    options: [
      { value: field, label: `${field}すべて` },
      ...subfields
        .filter((subfield) => subfield.field === field)
        .map((subfield) => ({
          value: fieldChoice(field, subfield.key),
          label: subfield.name,
          selectedLabel: `${field} ＞ ${subfield.name}`,
        })),
    ],
  }));
}
