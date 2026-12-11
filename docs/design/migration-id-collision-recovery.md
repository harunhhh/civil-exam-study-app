# DB移行IDの重複解消（Issue #308）

## 問題と修正

mainで一次問題の別解追加と採点結果の確認日時追加が、同じrevision `c6d0e4f8a123`、同じ親 `b5c9d3e7f012` を使用していた。DBに記録されたIDだけでは、どちらの列が適用済みか判別できない。

採点確認日時の移行ID `c6d0e4f8a123` と後続の `d7e1f5a9b234` は維持する。一次別解の移行は新しい `e8f2a6b0c345` に変更し、親を `d7e1f5a9b234` とする。最終headは1つ。手動stampや、保存済みのバージョン番号の書き換えは不要。

```
b5c9d3e7f012 → c6d0e4f8a123 → d7e1f5a9b234 → e8f2a6b0c345
```

- c6は `peer_reviews.feedback_seen_at` がない場合だけ追加する。
- e8は `first_exam_questions.alt_choices` と `peer_reviews.feedback_seen_at` を調べ、不足する列だけ追加する。既存の値・確認日時・別解は書き換えない。
- これにより、旧c6/d7が別解だけ・確認日時だけ・両方のいずれを意味していても、通常の `alembic upgrade head` で同じモデル定義にそろう。
- 別解列に値がある場合、e8のdowngradeは列を削除する前に停止する。確認日時は移行先d7の構成として保持する。
- 旧c6に別解列が残った状態でc6より前へ直接downgradeする操作は拒否する。先にupgrade headで状態を整える。既存の問題別フィードバックのdowngrade保護も維持する。

## 運用と検証

本番DBへは自動適用しない。適用先を確認し、書き込みを止め、SQLiteのbackup APIなどで整合したバックアップを作成する。さらに複製したDBで `alembic upgrade head` と `alembic check` を実行し、既存列の全値・件数、`PRAGMA foreign_key_check`、`PRAGMA integrity_check` を比較する。その後、承認済みの対象だけに適用する。

修正テストは新規DBのhead一意性、旧b5/c6/d7の8通りの列構成、繰り返しupgrade、NULL列のdowngradeと再適用、別解データがあるdowngradeの拒否を検証する。一次の問題・回答、二次の回答、採点コメント・確認日時・別解を含む全既存テーブルの既存列を比較する。

指定DBコピーの複製でも既存40テーブルの値・受験記録5件を保持し、モデル定義との差分なし・外部キー・SQLite整合性が正常であることを確認した。本番DB・.envは変更しない。

## 今回の適用結果

指定コピー `/home/<user>/本番環境DBコピー/app.db` をバックアップしてからe8f2a6b0c345へ更新した。バックアップは `/home/<user>/本番環境DBコピー/移行ID重複修正前-20261029-133236.db`。既存40テーブルの既存列の全値・受験記録5件を保持し、foreign_key_check、integrity_check、alembic check、API readyを確認した。検証ログは `/tmp/revision-collision-migration-tqpdgfb0`。本番DB・.envへの適用は行っていない。
