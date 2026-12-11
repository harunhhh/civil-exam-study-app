# F07 画像パスの制限とパストラバーサル対策

`data`内全体を許可していた完全削除時の画像ファイル処理を、`data/images`内の許可画像だけに限定する。
DBの図の場所（question_images・blank_imagesのimage_path）が誤ってDB・バックアップを指していても、それらを削除しない。

共通処理 `app.core.image_paths` は、読み込み・削除の入口で次を確認する。

- 相対パスの先頭は `images/`。`..`・絶対パス・UNC・バックスラッシュ・空の要素を拒否。
- NULなどの制御文字、Windowsの代替データストリームのコロン、予約デバイス名を拒否。
- パーセントによる多重解釈を避けるため、パーセントを含む画像名を拒否。
- 拡張子はpng/jpg/jpeg/gif/webpのみ。SVG/HTMLは許可しない。
- 実パスを解決し、画像フォルダ配下にある通常のファイルであることを確認。
- 画像フォルダ・中間フォルダ・ファイルのシンボリックリンクやジャンクションを拒否。

危険なDB値・リンク・見つからない画像は削除処理でスキップする。
APIへの適用は、問題図の実DB配信機能（F04/F05）のPRと連携する。
このPR単独では、未マージの問題図配信ルートを書き換えない。

確認：`python -m pytest tests/test_image_path_security.py tests/test_purge_deleted.py -q`。
すべて一時フォルダ・ダミーファイルで検証する。リンクテストはWindowsの作成権限がない場合skipする。
リンクを変更できる攻撃者との検証・利用間の競合を完全に解決するものではないため、
サーバーの画像ディレクトリに利用者の直接書き込み権限を与えない。

参考：[OWASP Path Traversal](https://owasp.org/www-community/attacks/Path_Traversal)。
