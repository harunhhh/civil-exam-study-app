# 問題編集の画像UIと1次解説画像

Issue: #416

1次・2次の分類設定は `WorkspaceClassificationField` で大分類・小分類を同時に更新する。既存の分類フィルターの絞り込み動作を保持する。

`WorkspaceImageZone` の登録済み画像は常時表示し、ファイル選択とドラッグ＆ドロップを折り畳む。閉じても追加した画像を保持する。確認ウィンドウは画像と画面の寸法に合わせる。

1次解説画像は `first_exam_explanation_images` に順序付きで保存し、採点後に表示する。受験前には公開しない。更新で画像項目を省略すると保持、空配列で解除。バックアップ・削除時の共有参照チェックにも含める。

承認済みDBコピー `/home/<user>/本番環境DBコピー/app.db` を `b7c8d9e0f1a2` へ移行。本番DB・.envは未変更。バックアップ: `/tmp/first-explanation-migration-cehjbpo3/before.db`。別コピーで先行検証後、既存43テーブル10035行の保持・integrity_check・foreign_key_checkを確認。

検証: バックエンド879 passed / 34 skipped / 13 subtests passed、フロント84テストファイル成功、型検査・ESLint・Prettier・ビルド・Ruff成功。既存のTestClient非推奨、import混在、500KB超チャンク警告あり。

Chromium＋架空APIで画像表示・分類設定・折り畳み後の保持・解説画像の保存再表示を確認。1440/768/390/320pxで横はみ出し・JS例外なし。画面から実DBへの保存は行っていない。

ログ: `/tmp/first-explanation-backend-final.log`、`/tmp/image-editor-fixes-front-tests.log`、`/tmp/image-editor-fixes-check-final.log`、`/tmp/image-editor-fixes-build.log`。

## 混在画像の並べ替え（Issue #417）

保存済み画像と追加画像を同じ折り畳み枠に表示する。問題・小問・解説・別解・1次選択肢それぞれで並べ替えを保持し、プレビューと保存にも同じ順序を使う。`workspaceImageOrder.ts` が下書き内の順序を解決する。トリミングで置き換えても元の位置を保持する。

2次登録APIの追加画像に任意の `position` を渡し、保存済み画像の間にも挿入する。省略時は従来どおり末尾追加。ファイルと保存応答の対応順は変更しない。DB定義変更はない。

画像欄は問題・小問を切り替えた際も初期折り畳み。問題タブの左右移動ボタンは表示領域の約70%ずつ移動する。小画面では画像名と操作ボタンを上下に配置する。

検証: 関連バックエンド30件成功、フロント85テストファイル成功。Chromium＋架空APIで混在画像の上下移動・保存再表示、折り畳み、タブ左右移動、1440/768/390/320pxを確認。ログは `/tmp/image-order-{front-tests,back-tests,browser,check,build}.log`。本番DB・.env未変更。
