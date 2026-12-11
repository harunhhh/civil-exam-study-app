# F08 解説の追加・編集API

`PUT /api/admin/questions/{question_id}/explanations`は`{"explanations":[{"blank_id":1,"body":"本文"}]}`を受け取る。
空欄がすべて対象問題に属することを検証してから、新しい版をINSERTする。旧版のUPDATE・DELETEはしない。
空本文・重複ID・削除済み問題を拒否し、管理者IDとUTC更新日時を記録する。
返却は`explanations`に`explanation_id/blank_id/body/updated_by/updated_at`を持つ。
複数空欄を1トランザクションで保存する。問題詳細と採点APIは各空欄の最新版を返す。
確認: 2回更新で2版残ること、最新表示、別問題の空欄がある場合の全件取消、管理者権限をテスト。
