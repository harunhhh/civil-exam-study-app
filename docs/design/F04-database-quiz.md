# F04・F05 実DBからの出題

`GET /api/filters`、`POST /api/quiz-sessions`をチームの問題・分野・空欄・選択肢に接続する。
分野は`display_order`順、年度は降順。論理削除済みの問題は除外し、条件に合う問題を重複なく抽出する。
空欄がない未完成問題は出題しない。選択肢をシャッフルし、正答・別解を出題レスポンスに含めない。

問題の図は認証必須の`GET /api/questions/{question_id}/images/{question_image_id}`、解答の図は`GET /api/blank-images/{blank_image_id}`で配信する（2026-10-15 に1枚だけの`/image`から変更）。
`data/images/`配下のPNG・JPEG・GIF・WebPだけを扱い、相対パスの逸脱や削除済み問題を拒否する。
ファイルがない場合は404。出題の`images`（`label`・`url`の一覧）に問題の図のURLを、採点結果の`images`に解答の図のURLを返す。

確認: 一時SQLiteで分野順・年度指定・論理削除・正答非公開・図のパス逸脱をテストする。
