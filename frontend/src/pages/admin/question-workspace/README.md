# 問題追加・編集の構成

`PairedQuestionAddPage.tsx` は画面の入口。画面・操作を機能単位で分離しており、DB/APIの契約は既存のものを使う。現在の適用範囲は問題追加・編集画面。

## 配置

| 場所                                                                                               | 役割                                                                                                        |
| -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `QuestionWorkspaceView.tsx`                                                                        | レイアウトと各部品の組み立て                                                                                |
| `components/WorkspaceControls.tsx`                                                                 | ボタン、通常入力、ファイル入力、ラベルと欄の枠。ネイティブのref・disabled・submit・キーボード動作を引き継ぐ |
| `components/WorkspaceDialogHeader.tsx`                                                             | 7種類のウィンドウの見出しと閉じる操作                                                                       |
| `components/WorkspaceRecordsDialog.tsx`                                                            | 検索・絞り込み、一覧とプレビューの構成                                                                      |
| `components/WorkspaceFirstRecordRow.tsx`、`WorkspaceSecondRecordRow.tsx`                           | 1次・2次の一覧行とチェック                                                                                  |
| `components/WorkspaceRecordActions.tsx`、`WorkspaceSingleRecordAction.tsx`                         | 全件追加・チェック分の追加・プレビュー中の単独追加                                                          |
| `components/WorkspaceTabs.tsx`                                                                     | 問題タブ、年度の色、閉じる操作                                                                              |
| `components/WorkspaceFirstExamEditor.tsx`                                                          | 1次問題の基本設定、問題文、4択と正解・別解                                                                  |
| `components/WorkspaceSecondExamEditor.tsx`                                                         | 2次編集の組み立て                                                                                           |
| `components/WorkspaceQuestionIdentity.tsx`、`WorkspaceQuestionSettings.tsx`                        | 級・年度・番号、形式・分類など                                                                              |
| `components/WorkspaceSubquestionNavigation.tsx`、`WorkspaceSubquestionEditor.tsx`                  | 共通・小問・解答の切り替えと小問の編集                                                                      |
| `components/WorkspaceQuestionBody.tsx`、`WorkspaceAnswerEditor.tsx`                                | 問題文、正答・別解・選択肢・解説                                                                            |
| `components/WorkspaceImageGallery.tsx`、`WorkspaceImageZone.tsx`、`WorkspaceGalleryPagination.tsx` | 画像一覧・配置先・表示先・切り取り操作・ページ移動                                                          |
| `components/WorkspaceImportDialog.tsx`、`WorkspaceImportPanel.tsx`、`WorkspaceFilePicker.tsx`      | CSV/PDFの選択・読み込み・取り込み状況                                                                       |
| `components/WorkspaceRecoveryPanel.tsx`                                                            | 前回の下書き復元                                                                                            |
| `components/WorkspaceHistoryDialog.tsx`                                                            | ブラウザー下書きとDB保存履歴、プレビュー                                                                    |
| `components/WorkspaceReportsDialog.tsx`、`WorkspaceFocusedReport.tsx`                              | 報告一覧と選択中の問題に関係する報告                                                                        |
| その他の `components/Workspace*`                                                                   | 作成種別、旧1次編集、CSV出力、上部操作、保存バー、空の編集欄など                                            |
| `use*State.ts`                                                                                     | 一覧・報告・履歴・取り込み・画像・1次編集・編集本体の7系統の状態                                            |
| `useQuestionWorkspace.ts`                                                                          | 派生値、初回取得・自動保存・離脱確認などのライフサイクルと機能の接続                                        |
| `createWorkspaceActions.ts`                                                                        | 現在のレンダーの状態へ操作を接続。作成時には状態を読み出さない                                              |
| `actions/`                                                                                         | 下書き、タブ、一覧、報告、履歴、取り込み、画像、編集、1次編集、保存の10系統                                 |
| `workspaceModel.ts`                                                                                | 表示・プレビュー用の整形、定数、ファイル比較、エラー文言                                                    |
| `workspaceTypes.ts`                                                                                | 操作に渡す依存値と、部品ごとに使う値の型                                                                    |

既存の共有部品 `WorkspaceSelect`、`WorkspaceHistoryList`、`ImportImageTools`、`ExperienceAutoTextarea`、`QuizPrompt`、`QuizAnswerField`、`FigureList` などは現在の場所から利用する。共有API・下書きの純粋処理・IndexedDB保存も既存モジュールを使う。

## 維持する動作

- 行クリックはプレビューだけを変更する。チェック分の追加とプレビュー中の1問だけの追加は別の操作。
- 同じIDの1次と2次を区別し、開いている問題の未保存編集を保持する。
- 文章欄は既存の自動伸縮・改行・文字数制限を維持する。
- 履歴・画像の小問番号・画像ID・version/updated_atによる競合検出を保持する。
- 元のHTMLタグ・CSSクラス・ダイアログのrefを維持する。ボタンを部品へ移す際も、元のtypeとdisabledをそのまま渡す。
- 閉じたパネルをアンマウントせず、選択したファイルを保持する。タイマー・ResizeObserver・イベントの解除をライフサイクルに残す。
- 副作用を伴う操作は `actions/` から既存APIへ接続する。表示部品に新しいAPI呼び出しを足さない。

## 他画面へ適用するとき

この画面の検証済み部品を起点に、ボタン・入力欄・ファイル選択・ウィンドウ見出しを共通配置へ移す。今回の段階では他画面の実装や全体CSSは変更しない。共有プレビュー・画像・下書きモジュールの既存利用先も保持する。

## 検証

82テストファイル、型検査・ESLint・Prettier・ビルドで検証する。既存の関数単位テストは移動した実際の操作ファイルを対象にし、画像切り取りの配置保持と閉じた画面からの操作を追加確認する。

Chromium＋架空APIで、履歴の日時選択・複数選択と復元、1次と2次の単独追加、チェックとプレビューの独立、解答の変更・小問切り替え後の保持、画像の追加・切り取りと小問別プレビュー、1440/768/390/320pxを確認する。実DBへの保存は行わない。

最終確認：全82テストファイル、型検査・ESLint・Prettier・ビルド・diffチェック成功。既存の58操作について、移動前後の処理本文のASTが一致することも比較した。ビルドには既存のimport混在・500KB超チャンクの警告あり。Issue #415。ローカル確認後に他画面へ適用する。

## ローカルで確かめる

起動の手順と、いま使っている DB を変えずに PR を確かめる方法は、リポジトリ直下の [README](../../../../../README.md) の「ローカルでの実行方法（Windows）」を参照する。
この PR は DB の形の変更（`b7c8d9e0f1a2`：1次の解説画像）を含むので、取り込んだあとは `backend` で `alembic upgrade head` を実行する。

## 担当Aの共通基盤

汎用部品は `components/ui`、問題プレビューと実演習の描画入口は `components/question` へ整理した。`WorkspaceControls`・`WorkspaceSelect`・`WorkspaceDialogHeader`・`ExperienceAutoTextarea`・`ImportImageTools.ImportQuestionPreview` は互換入口として残し、既存DOMクラス・propsと未移行画面を保つ。他画面へは `components/ui/README.md` の公開APIを使い、`paired-import.css` や `.paired-import-page` を持ち出さない。
