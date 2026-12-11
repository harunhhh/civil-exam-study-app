# F11 Windowsでの日本時間集計

Gitの固定依存だけを入れた新しいWindows仮想環境では、Asia/TokyoのZoneInfoが見つからず管理者成績APIが失敗した。
日本時間を固定のUTC+9として扱い、OSのタイムゾーンデータや追加のtzdataパッケージへの依存を除く。
既存の試験日・バックアップ処理と同じ方式。日本時間の日付境界、14日分の集計範囲、DBのUTC保存は維持する。

確認：新規仮想環境でpython -m pytest -q。
既存のtest_admin_grade_records_japan_dates_and_deleted_exclusionで、日本時間の境界と削除済みの除外を確認する。
API・DB・依存パッケージ・画面は変更しない。
