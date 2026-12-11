import { emailSuffix } from '../registrationEmail.ts';

/**
 * メール欄に貼り付けたときの値。@ を含む文字（メールアドレス全体）を貼ったら、
 * あらかじめ入っているドメインと重ならないよう、欄の中身を貼った文字で置き換える。
 * @ を含まないとき（@ より前だけを貼ったとき）は null（ふつうの貼り付けのまま）。
 */
export function pastedEmail(pasted: string) {
  const text = pasted.trim();
  return text.includes('@') ? text : null;
}

/** ドメインが 2 つ以上続いたら 1 つにする（例：a@x.jp@x.jp → a@x.jp） */
export function collapseDuplicateSuffix(value: string, suffix = emailSuffix()) {
  if (!suffix) return value;
  const twice = suffix + suffix;
  let result = value;
  while (result.includes(twice)) result = result.replace(twice, suffix);
  // 先頭のドメインの後ろに、アドレス全体が入ってしまった形（@x.jpa@x.jp）
  if (result.startsWith(suffix) && result.indexOf('@', 1) > 0) {
    const rest = result.slice(suffix.length);
    if (rest.includes('@')) result = rest;
  }
  return result;
}
