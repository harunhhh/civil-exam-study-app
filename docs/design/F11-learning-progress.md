# F11 学習進捗・管理者成績API

`GET /api/me/progress`は認証ユーザだけの`fields/answered_count/correct_count/question_count/accuracy/last_answered_at`を返す。
fieldsは表示順に並び、未学習分野も0件。正答率は空欄ごとの全解答履歴の正解数÷解答数×100（0〜100%、小数2桁）。
question_countは解いた問題のユニーク数。繰り返し解答はanswered_countと正答率に反映し、問題数は増やさない。
日時はUTCのオフセット付き。集計に保存済みis_correctを使い、現在の正答で再採点しない。

個別`GET /api/admin/learners/{user_id}/answers`はprogressと空欄単位の履歴itemsを新しい順に返す。
削除済みユーザ・問題の履歴は集計から除外する。学習者は管理APIを使えず、ユーザIDで他人の成績を指定できない。
画面は「管理者が成績・履歴を閲覧できる」ことを学習者へ表示する（フロント担当）。
確認: 再解答・50%集計・自分以外の拒否・履歴ページング・UTC・論理削除をテスト。
