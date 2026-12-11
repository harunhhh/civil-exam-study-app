import { matchesGradeUser } from './gradeUserSearch.ts';

// 成績確認で、ユーザを一覧から複数選ぶための処理（F23）
export type GradeUser = {
  id: number;
  name: string;
  loginId: string;
  role: 'learner' | 'admin';
  // 学習者が自分で選ぶ受ける級と学習中（F20）。プレビューのサンプルにはないこともある
  targetGrade?: '1' | '2' | 'both' | null;
  isStudying?: boolean;
};

// 絞り込みの文字が空なら全員、入っていれば氏名・メールアドレス（@より前）の一部で絞る
export function filterGradeUsers<T extends GradeUser>(
  users: T[],
  query: string,
) {
  return query.trim()
    ? users.filter((user) => matchesGradeUser(user, query))
    : users;
}

// 選んだ順ではなく、一覧の並び（ID順）で持つ。同じ人を二重に入れない
export function toggleGradeUser(
  selected: number[],
  id: number,
  users: GradeUser[],
) {
  const next = selected.includes(id)
    ? selected.filter((value) => value !== id)
    : [...selected, id];
  const order = new Map(users.map((user, index) => [user.id, index]));
  return next.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
}

// 絞り込んで見えている人を、今の選択に足す
export function selectShownGradeUsers(
  selected: number[],
  shown: GradeUser[],
  users: GradeUser[],
) {
  const ids = new Set([...selected, ...shown.map((user) => user.id)]);
  return users.filter((user) => ids.has(user.id)).map((user) => user.id);
}

// 「表示対象：」に出す文。3人までは名前を並べ、それより多ければ人数だけにする
export function describeGradeSelection(selected: number[], users: GradeUser[]) {
  const chosen = users.filter((user) => selected.includes(user.id));
  if (chosen.length === 0) return '選んだユーザ（未選択）';
  if (chosen.length === 1) {
    const [user] = chosen;
    return `${user.name}さん（ID：${user.loginId}）`;
  }
  if (chosen.length <= 3) {
    return `${chosen.map((user) => `${user.name}さん`).join('、')}（${chosen.length}人）`;
  }
  return `選んだユーザ（${chosen.length}人）`;
}
