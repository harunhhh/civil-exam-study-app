# F07 問題管理API

API案の6本を実装。入力は`grade/year/number/field_id/text/images/blanks`（2026-10-15 に`image_path`から`images`に変更。空欄にも`images`）。
空欄は`blank_id`（既存なら省略可）・`label/correct_answer/alt_answers/choices`。
一覧は`items/total/page/per_page`。`grade/year/field_id/has_explanation/deleted`で絞り込む。
`has_explanation=false`は少なくとも1つ解説未登録の空欄がある問題。
詳細は管理者だけに正答・別解・最新解説を返す。削除済み詳細も確認可能。

更新は既存ラベルか空欄IDで対応付け、IDと解説・解答履歴を維持する。
履歴または解説がある空欄の削除・既存記号の変更を拒否する。
選択肢・別解だけを置き換える。問題文の{{記号}}と空欄一覧を一致させる。
同じ級・年度・番号が削除済みなら365日以内に限り同じ問題を復元して更新する。
問題削除では`deleted_at`だけを変える。図は`data/images/`配下の相対パス。
確認: ID・履歴の保持、重複登録、削除・復元、解説フィルター、不正空欄・図パス、権限をテスト。
