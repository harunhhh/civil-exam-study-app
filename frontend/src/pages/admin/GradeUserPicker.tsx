import { useState } from 'react';
import { Button, Field, SearchInput } from '../../components/ui';
import {
  filterGradeUsers,
  selectShownGradeUsers,
  toggleGradeUser,
  type GradeUser,
} from './gradeUserSelection';
import { targetGradeLabel } from './userManagementPreview';

// 成績確認で、全ユーザの一覧から複数人を選ぶプルダウン（F23）
export default function GradeUserPicker({
  users,
  selected,
  onChange,
}: {
  users: GradeUser[];
  selected: number[];
  onChange: (next: number[]) => void;
}) {
  const [query, setQuery] = useState('');
  // 「ユーザを選ぶ」にしたらすぐに一覧と絞り込みを出す。選び終えたら見出しで閉じられる
  const [open, setOpen] = useState(true);
  const shown = filterGradeUsers(users, query);
  const chosen = users.filter((user) => selected.includes(user.id));
  return (
    <div className="grade-user-picker">
      <details
        className="grade-user-dropdown"
        open={open}
        onToggle={(event) => setOpen(event.currentTarget.open)}
      >
        <summary>
          ユーザを選ぶ（{selected.length}人選択中／全{users.length}人）
        </summary>
        <div className="grade-user-dropdown-body">
          <Field className="dialog-field" htmlFor="grade-user-filter">
            氏名・メールアドレス（@より前）で絞り込む
            <SearchInput
              id="grade-user-filter"
              value={query}
              maxLength={100}
              placeholder="一部だけでも絞り込めます"
              onChange={(event) => setQuery(event.target.value)}
            />
          </Field>
          <div className="grade-user-bulk">
            <Button
              type="button"
              variant="secondary"
              disabled={shown.length === 0}
              onClick={() =>
                onChange(selectShownGradeUsers(selected, shown, users))
              }
            >
              {query.trim() ? '表示中の人をすべて選ぶ' : '全員を選ぶ'}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={selected.length === 0}
              onClick={() => onChange([])}
            >
              選択をすべて外す
            </Button>
          </div>
          {shown.length === 0 ? (
            <p>
              該当するユーザがいません。氏名か、メールアドレスの@より前を変えて絞り込んでください。
            </p>
          ) : (
            <ul className="grade-user-list">
              {shown.map((user) => (
                <li key={user.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={selected.includes(user.id)}
                      onChange={() =>
                        onChange(toggleGradeUser(selected, user.id, users))
                      }
                    />
                    <span>
                      <span className="grade-user-name">
                        <strong>{user.name}</strong>
                        {user.role === 'admin' && (
                          <span className="grade-user-role">管理者</span>
                        )}
                        {user.isStudying && (
                          <span className="grade-user-studying">学習中</span>
                        )}
                      </span>
                      <small>ID：{user.loginId}</small>
                      {user.targetGrade !== undefined && (
                        <small>
                          受ける級：{targetGradeLabel(user.targetGrade)}
                        </small>
                      )}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      </details>
      {chosen.length > 0 && (
        <ul className="grade-user-chips" aria-label="選んでいるユーザ">
          {chosen.map((user) => (
            <li key={user.id}>
              {user.name}
              <button
                type="button"
                aria-label={`${user.name}さんを外す`}
                onClick={() =>
                  onChange(toggleGradeUser(selected, user.id, users))
                }
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
