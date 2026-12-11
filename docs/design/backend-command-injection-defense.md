# OSコマンド・インジェクションを避ける方針

バックエンドのAPI・運用スクリプトでは、利用者の入力をOSのコマンドとして実行しない。
現在のapp/scriptsには外部コマンドを起動する処理がなく、ファイル操作はpathlib等、DB操作はSQLAlchemy等を使う。
そのため既存の危険なコマンド文字列を修正する作業ではなく、危険な実行入口を導入しないための検査を追加する。

`python -m scripts.check_command_safety` はソースをASTとして読み、実行せずに次の導入を検出する。

- subprocessのimport（別名importも含む）
- os.system / os.popen / os.exec* / os.spawn*
- asyncio.create_subprocess*、eval / exec

検出すると非ゼロで終了する。pytestにも検査を組み込むため、通常のテストで違反を確認できる。
`;`・`&`・パイプなどを入力から一律削除する方式ではなく、命令として実行する入口を使わない方針。
テストの攻撃例はソースとして解析するだけで、OSコマンドを実行しない。

## 限界と今後

この検査は既知の構文を対象とする回帰防止で、全ての別名代入・getattr・動的import・外部ライブラリ内部の実行を検出するものではない。
任意コード実行への完全な防御や、コードレビュー・依存ライブラリ更新の代わりにはならない。
PDF変換の固定モジュール読み込みには、利用者が指定したPythonファイルを渡さない。
外部プログラムが必要になった場合は、先に設計をレビューし、固定した実行ファイル・引数配列・shell=False・
許可するオプション・タイムアウト・実行権限を確認して方針を更新する。

確認：`python -m pytest tests/test_command_safety.py -q`。
参考：[OWASP OS Command Injection Defense Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/OS_Command_Injection_Defense_Cheat_Sheet.html)。
