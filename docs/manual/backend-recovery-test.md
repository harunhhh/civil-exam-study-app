# バックアップ復元の検証

2026-10-14。架空データ・一時SQLiteのみ。実DB、DB定義、保存間隔を変更しない。

```powershell
# backend/で実行
.\.venv\Scripts\python.exe -m pytest tests/test_backup_recovery.py tests/test_backup_db.py tests/test_backup_bundle.py -q
```

最新Alembicまで適用したデモDBを、既存のscripts.backup_dbで取得する。
接続を維持し、チェックポイント前の更新がWALにある状態で全テーブルの値を比較する。
バックアップ後に元DBを更新し、別名へコピーした復元候補にはその変更が混入しないことを検証する。
候補のintegrity_check・foreign_key_checkと、APIログイン・既存履歴・出題・採点・新しい履歴保存を確認する。
破損した取得元では取得に失敗し、既存のバックアップが残ることも確認する。

関連14テスト成功。既存の2か月間隔・試験翌日・6世代のテストも維持。
2026-10-22更新：DB全体と参照画像を同じ世代へ保存する方式に拡張し、WALを含むDBと画像の復元・画像APIの応答を検証する。
未接続検出・失敗時の旧世代保持・ハッシュ検証は `tests/test_backup_bundle.py` で一時フォルダを使って確認する。
企業PCの保存先権限、実HDD、Windows定期実行、
実ブラウザ経由の復旧は未検証。運用手順（PR #97）に沿って別途確認する。
このテストは自動で本番DBを復元するツールではない。
