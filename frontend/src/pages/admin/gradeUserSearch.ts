// 成績参照のユーザ検索。氏名と、メールアドレスの @ より前の一部で探す（大文字・小文字は区別しない）。
// 社員は全員同じ会社のドメインなので、ドメインまで対象にすると、ほとんどの文字で全員が当たってしまう。
export function matchesGradeUser(
  user: { name: string; loginId: string },
  query: string,
) {
  const text = query.trim().toLocaleLowerCase();
  const local = user.loginId.split('@')[0].toLocaleLowerCase();
  return (
    text !== '' &&
    (user.name.toLocaleLowerCase().includes(text) || local.includes(text))
  );
}
