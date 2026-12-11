/**
 * 西暦年度を和暦併記の文字列に変換する。
 * 例: 2024 -> "令和6年度（2024）"
 *     2019 -> "令和1年度（2019）"
 *     2018 -> "平成30年度（2018）"
 *     2008 -> "平成20年度（2008）"
 */
export function formatEraYear(year: number): string {
  if (year >= 2019) {
    return `令和${year - 2018}年度（${year}）`;
  }
  if (year >= 1989) {
    return `平成${year - 1988}年度（${year}）`;
  }
  return `${year}年度`;
}
