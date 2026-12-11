# 問題追加画面の入力UI統一と他画面の洗い出し

2026-11-04。今回の適用先は PairedQuestionAddPage と、この画面から開く履歴・問題プレビューなどの小ウィンドウのみ。他画面へ共通スタイルを一括適用しない。

## 今回の変更

- 残っていた19個のネイティブ選択欄を、既存の分類メニューと同じ FilterPopover に合わせる。画像ページ、画像の表示先、級、区分、問題形式、報告選択、旧1次編集、プレビューの解答切り替え、履歴の日時を含む。文字列から数値へ変換する処理・更新関数・保存APIは維持する。
- 履歴の「この時点の作業全体を戻す」を上にも置く。下側の同じ操作も残す。
- 検索欄・問題文・解答・年度などの入力欄は、丸い緑系の枠と画面のフォントに統一する。既存 AutoTextarea の自動伸縮・改行は変更しない。実際の解答画面と共通のプレビュー入力欄には編集用スタイルを当てない。
- 直接画像追加のファイル入力は file-selector-button をこの画面内だけで装飾する。ファイル読み込み・複数選択・ファイル形式・容量制限は変更しない。
- タブは例「2級1次・令和8年度・前期・問題3」。西暦の併記とCSVの文字、重複した試験種別を除く。「登録済み／新規」と問題形式は下段に残す。元からの背景色に加え、年度の線と丸印を使う。年度色は8色で循環し、年の文字も常に表示して色だけに頼らない。
- ImportQuestionPreview は他画面からも使うため、workspaceControls が指定された場合だけ新メニューを使う。模擬問題作成画面などは従来の選択欄を維持する。

## ファイル選択の全該当箇所

TSXの input type=file を列挙。共通部品への参照があるため、表示されるボタン数との一致を表すものではない。A04は開発用の旧UIと実画面への入口を持つ。UserCsvImportはユーザ管理から使う。

| ソース | ネイティブファイル入力の定義数 |
| --- | --- |
| pages/admin/A03QuestionEditPage.tsx | 1 |
| pages/admin/A04QuestionAddPage.tsx | 2 |
| pages/admin/PairedQuestionAddPage.tsx | 3 |
| pages/admin/UserCsvImport.tsx | 1 |

## テキスト入力の全該当箇所

TSXの通常input（type省略を含む）、検索、メール、パスワード、数値、日付時刻、textarea、AutoTextarea、EmailInputの定義を列挙。checkbox・radio・range・hiddenは対象外。共通部品の定義と呼び出しが両方あるため、件数を画面数として合算しない。日付・メール等は専用の制約や入力補助があり、将来の統一時も保存形式とキーボード操作を保つ。

| ソース | 入力の種類・定義数 |
| --- | --- |
| components/EmailInput.tsx | text: 1 |
| components/ExperienceAnswerForm.tsx | textarea: 1 |
| components/ExperienceAutoTextarea.tsx | textarea: 1 |
| components/FilterPopover.tsx | search: 1 |
| components/NoticeDateTimeField.tsx | date: 1 |
| components/QuestionLinkPicker.tsx | text: 1 |
| components/QuizAnswerField.tsx | textarea: 1、text: 1 |
| pages/admin/A02UserManagementPage.tsx | EmailInput: 1、dynamic: 1、text: 2、email: 1、password: 1、search: 1 |
| pages/admin/A03QuestionEditPage.tsx | textarea: 2、text: 1 |
| pages/admin/A04QuestionAddPage.tsx | text: 3、textarea: 2 |
| pages/admin/A06ExamDatesPage.tsx | text: 1、date: 1 |
| pages/admin/A09AnnouncementsPage.tsx | text: 1、textarea: 1 |
| pages/admin/A10MockExamsPage.tsx | number: 2、text: 1、textarea: 1 |
| pages/admin/A11ExperienceFormatsPage.tsx | text: 1、ExperienceAutoTextarea: 3、number: 1 |
| pages/admin/ClassificationEditorPage.tsx | text: 1 |
| pages/admin/FieldManagementPanel.tsx | text: 2 |
| pages/admin/GradeUserPicker.tsx | search: 1 |
| pages/admin/ImageCropDialog.tsx | number: 1 |
| pages/admin/MockExamGradingPage.tsx | AutoTextarea: 1 |
| pages/admin/MockExamQuestionDetails.tsx | textarea: 6 |
| pages/admin/MockExamQuestionPicker.tsx | text: 2 |
| pages/admin/MockExamReviewAssignments.tsx | text: 1 |
| pages/admin/PairedQuestionAddPage.tsx | number: 7、AutoTextarea: 13、text: 3、search: 1 |
| pages/admin/QuestionPreviewDialog.tsx | text: 1 |
| pages/learner/F14ReportPage.tsx | textarea: 1 |
| pages/learner/MockExamPracticePage.tsx | textarea: 2 |
| pages/learner/MockExamReviewPage.tsx | textarea: 1 |
| pages/learner/S01LoginPage.tsx | EmailInput: 1、dynamic: 1 |
| pages/learner/S06MyPage.tsx | text: 1 |
| pages/learner/StudyGoalEditor.tsx | text: 1 |

分類メニューの全画面展開は別の確認段階。他画面のテキスト欄・ファイル選択はこの一覧を起点に、各画面を確認してから適用する。

## 検証結果

フロントの全81テストファイル、型検査、ESLint、Prettier、ビルド、diffチェックが成功。ビルドには従来のimport混在・500KB超チャンクの警告が残る。

実Chromiumと架空APIで履歴日時の検索・切り替え、上下一対の全体復元ボタン、選択履歴の復元、1次の級・区分の変更、タブ表記、ファイル選択ボタンの角丸、文章欄の改行・長文での自動伸縮を確認。1440/768/390/320pxで横はみ出しとJS例外なし。320pxで既存の画像追加ボタンの案内がはみ出す箇所も折り返しで修正した。実APIへの更新リクエストなし。DB/APIの保存契約は変更していない。

## 問題一覧の追加操作の調整

問題行をクリックするとプレビューだけを切り替える。チェックは複数選択専用とし、行クリックでは変更しない。プレビュー側の「この問題だけをタブに追加」はチェックの有無にかかわらず、表示中の1問だけを開く。上の選択分の追加ボタンは、チェックした問題だけをまとめて追加する。従来の行ごとの「編集する」も維持する。

追加・全件追加・解除の3ボタンは高さ48px、内容に合う幅にし、狭い幅では折り返す。プレビューの単独追加ボタンも同じスタイルを使う。

単独追加はChromium＋架空APIで、別の問題にチェックを付けたままプレビュー中の1問だけが追加されることを1次・2次の両方で確認。行クリックでチェックが増えないことと、1440/768/390/320pxで横はみ出し・JS例外がないことも確認した。

## コンポーネント化後の参照先

上の入力定義数はコンポーネント化前の調査時点のもの。問題追加・編集の入口は `PairedQuestionAddPage.tsx`、実装は `frontend/src/pages/admin/question-workspace/` に整理した。画面・入力・ファイル選択・ウィンドウの部品と、機能ごとの状態・操作の対応は同フォルダの `README.md` を参照する。他画面の入力欄・ファイル選択の適用範囲はこの段階では広げていない。
