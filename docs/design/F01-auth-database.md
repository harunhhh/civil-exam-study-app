# F01 認証とDB連携

`users.login_id`を既存APIの`email`、`user_id`を`id`として返す。CookieとAPIの契約は維持する。
`sessions`にはSHA-256ダイジェストとUTCの有効期限だけを保存する。SQLiteから読み込む際にUTCを補う。
削除済みユーザ、期限切れ・偽造Cookieは401。DB未初期化は秘密情報を含めない503。
ログアウトはDBのセッションを削除し、Cookieを消す。

初回は `backend/` でマイグレーションを適用してから以下を実行する。

```powershell
.\.venv\Scripts\python.exe -m scripts.create_admin --email admin@example.com --name 管理者
```

メールアドレスは実際の社内アドレスに置き換える。パスワードは表示されない対話入力で設定する。
ユーザの追加・編集はF02の管理APIで行う。開発用DBへのサンプルユーザの自動登録は行わない。
テストは一時SQLiteに架空ユーザを作り、Cookie発行・永続化・失効・論理削除を確認する。
