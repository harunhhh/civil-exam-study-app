# 管理APIと取り込みの同時操作

2026-10-14。ファイルSQLite・WAL・独立Cookieの架空管理者2人で検証。
各ケースを5回繰り返す。実データ・DB定義・画面は変更しない。

| 組み合わせ | 期待・確認結果 |
|---|---|
| 共通の問題を含む2件の取り込み | 201と400。成功した2問のみ保存、失敗した側の先行1問はロールバック |
| 取り込みと別問題の編集 | 201と200。versionが1増え、空欄ID・既存の採点履歴を保持 |
| 取り込みとユーザ更新 | 201と200。利用者versionが1増え、既存の履歴を保持 |

```powershell
# backend/で実行
.\.venv\Scripts\python.exe -m pytest tests/test_import_concurrency.py tests/test_concurrent_writes.py tests/test_save_conflict.py -q
```

関連12テスト成功。新規ケース3件のみでも成功。ruff成功。
同じレコードを同じversionで編集した場合の409、最後の管理者保護は既存テストで確認済み。
この検証は全ての競合順序の保証ではなく、企業PC・複数worker・大量PDF変換との同時稼働は未検証。
CSV取り込みは新規登録用であり、既存問題の上書き取り込み機能を追加する変更ではない。
