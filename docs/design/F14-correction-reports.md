# F14 修正報告API

認証ユーザの`POST /api/reports`は`question_id/content`と任意の`blank_id`を受け取る。
報告者IDは認証情報から記録する。空欄を指定する場合は対象問題との所属を検証する。
現在のreportsは空欄ID列を持たないため、対象空欄の記号を本文先頭に保存する。
新規報告はopen、UTCのreported_at。削除済み問題への新規報告は404。

管理者一覧は`items/total/page/per_page`、`status=open/resolved`で絞り込む。
`PATCH /api/admin/reports/{report_id}`の入力は`{"status":"resolved"}`。
削除済み問題の報告も残し、`question_deleted=true`で表示できるようにする。
報告者が消えた場合はreporter_nameをnullにする。完全削除時の動作は既存DBのCASCADE・SET NULLに従う。
確認: 投稿者の所属、管理者権限、削除済み問題、未対応絞り込み、対応済み更新をテスト。
