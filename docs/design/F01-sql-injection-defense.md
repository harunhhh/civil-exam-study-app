# F01 SQLインジェクション対策の確認

SQLAlchemyの `select` / `delete` / ORMで値をバインドする既存方式を維持する。
SQL文字列に入力値を連結せず、SQLの命令と値を分離することで、入力をDBの命令として実行させない。
引用符を禁止したり置換したりする方式ではないため、正当な文章中の記号も保持できる。

このPRでは既存処理に対する攻撃を想定した回帰テストを追加する。SQLの組み立て方の変更は不要だった。
一時SQLiteで次を検証し、開発用DBや実際の問題は使用しない。

- 認証ユーザの検索で、OR条件・DROP・UNIONを含む入力は実行SQLへ埋め込まれず、バインド値になる。
- セッショントークンにSQL風の文字を与えても、他のセッションを検索・削除できない。
- SQL風のパスワードでログインを突破できず、Cookie・セッションも発行しない。
- 引用符やSQL風の文字は通常の値として保存・検索でき、既存ユーザは削除されない。

確認：`python -m pytest tests/test_sql_injection_defense.py -q`。
このテストの対象は認証・セッションの実DBアクセスであり、将来追加する全SQLの安全性を保証するものではない。
他機能のレビューでも、値のバインドと動的な列名・並び順の許可リストを確認する。

参考：[OWASP SQL Injection Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html)。
