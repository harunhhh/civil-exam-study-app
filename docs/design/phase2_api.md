# フェーズ2 API仕様書（担当A設計）

> 2026-10-27 作成（担当A：DB・認証・試験日基盤）。他担当（B・C・D）の開発連携用。

## 1. 認証・ログイン制限（F18, F19）

### 新規登録の廃止（F18）
- `POST /api/auth/register` は廃止されました（404 Not Found を返します）。
- ユーザ登録は管理者がユーザ管理（A02）または CSV 一括インポートから行います。

### ログイン回数制限とアカウントロック（F19）
- **エンドポイント**: `POST /api/auth/login`
- **仕様**:
  - パスワードを 3 回連続で間違えた場合、そのアカウントは即座にロックされます（`users.locked_at` に日時が記録され、以降のログインは拒否されます）。
  - ロック時のレスポンス: HTTP 403 Forbidden
    ```json
    {
      "detail": "このアカウントは連続してログインに失敗したためロックされています。管理者にロック解除を依頼してください。"
    }
    ```
  - 時間経過による自動解除は行いません。管理者がユーザ管理（A02）からロック解除操作を行うことで解除されます。
  - パスワード認証に成功した場合は、連続失敗回数（`failed_login_count`）は 0 にリセットされます。

### ユーザ管理でのロック解除方法（担当B向け）
- `User` モデルの `locked_at = None`, `failed_login_count = 0` を更新・コミットすることでロックを解除できます。

---

## 2. 受ける級・学習中設定・試験日選択（F20, F21, F22）

### 学習者自身の試験設定取得（F20, F21, F22）
- **エンドポイント**: `GET /api/me/exam-settings`
- **対象**: ログイン中の学習者
- **レスポンス**:
  ```json
  {
    "target_grade": "1",
    "is_studying": true,
    "selected_exam_date_ids": [1, 3],
    "selected_exam_dates": [
      {
        "exam_date_id": 1,
        "name": "1級土木施工管理技術検定 第二次検定",
        "exam_date": "2026-11-15",
        "grade": "1",
        "days_remaining": 19,
        "version": 1
      },
      {
        "exam_date_id": 3,
        "name": "2級土木施工管理技術検定 第二次検定",
        "exam_date": "2026-11-22",
        "grade": "2",
        "days_remaining": 26,
        "version": 1
      }
    ]
  }
  ```
  - `target_grade`: `"1"`（1級）, `"2"`（2級）, `"both"`（両方）, または `null`（未選択）
  - `is_studying`: 学習中フラグ（`true` / `false`、デフォルト `true`）
  - `selected_exam_dates`: 学習者が選択した試験日のリスト（試験日昇順）。`days_remaining` は日本時間（JST）の今日からの残り日数。

### 学習者自身の試験設定更新（F20, F21, F22）
- **エンドポイント**: `PUT /api/me/exam-settings`
- **対象**: ログイン中の学習者（`Origin` ヘッダー必須）
- **リクエスト**:
  ```json
  {
    "target_grade": "both",
    "is_studying": true,
    "selected_exam_date_ids": [1, 3]
  }
  ```
- **レスポンス**: 更新後の上記設定オブジェクト


### 学習者が選べる試験日一覧の取得（F22）
- **エンドポイント**: `GET /api/exam-dates?page=1&per_page=20`
- **対象**: ログイン中のユーザ（学習者・管理者）。読み取り専用
- **パラメータ**: `page`（1以上）、`per_page`（1〜100、既定 20）。管理者用の `GET /api/admin/exam-dates` と同じ形です
- **レスポンス**:
  ```json
  {
    "items": [
      {
        "exam_date_id": 1,
        "name": "1級土木施工管理技術検定 第二次検定",
        "exam_date": "2026-11-15",
        "grade": "1",
        "version": 1
      }
    ],
    "total": 1,
    "page": 1,
    "per_page": 20
  }
  ```
  - `include_past=true` で過去日も含めます（既定 false）。`grade=1` または `grade=2` でその級と共通の試験日だけに絞れます。絞り込みとページングは併用できます。
  - 重複していたルートは1本に統一し、パラメータの有無によらずページ付き形式を返します。
  - **今日（日本時間）以降の試験日だけ**を返します。今日の試験日は含みます。過去の試験日は選べないため返しません。
  - 並びは試験日の早い順（同じ日は `exam_date_id` 順）です。
  - 全件ほしいときは、`per_page=100` で `page` を増やし、`page × per_page >= total` になるまで取得してください。
  - すでに選んでいた試験日が過去になった場合、この一覧には出ません。選択は `GET /api/me/exam-settings` の `selected_exam_date_ids` に残ります（`PUT` で送り直さない限り消えません）。

### 管理者の試験日設定（F21）
- **エンドポイント**: `POST /api/admin/exam-dates`, `PUT /api/admin/exam-dates/{exam_date_id}`
- **対象**: 管理者
- **リクエスト・レスポンス**:
  - `grade` 列（`"1"`, `"2"`, または `null`＝両方・共通）が追加されています。


## 3. 管理者による学習状況の変更（F20）

2026-10-27のユーザ追加方針により、学習者本人に加えて管理者も学習中の状態を変更できます。

- `PATCH /api/admin/users/{user_id}/study-status`：管理者のみ。Origin必須
- 入力：`{"is_studying": true, "version": 1}`。真偽値と現在の更新回数が必須
- 対象は削除されていない学習者のみ。管理者は400、削除済み・不存在は404
- 更新回数が古い場合は409。成功時は更新後のユーザ情報を返す
- 学習中だけを更新し、級・試験日選択・氏名・権限・パスワードは変更しない
- 学習中の更新では受ける級を変更しない。級の管理者変更は下記の専用APIで行う。CSV列は追加しない

### 管理者による受ける級の変更

- `PATCH /api/admin/users/{user_id}/target-grade`：管理者・Origin必須
- 入力：`{"target_grade": "both", "version": 1}`。級は `"1"`・`"2"`・`"both"`・nullのみ
- 対象は未削除の学習者。更新回数必須、競合は409。更新後のユーザを返す
- 級だけを更新し、学習中・選択済み試験日・他のユーザ情報は保持する
- 一覧はフロントで全ページ分を取得後、ページ分け前に学習中の学習者を優先。同順位の順序と削除済み一覧の順序は維持する


## 2026-10-28 お知らせのリンク学習の完了人数・回答（管理者）

ユーザの追加要望。本人の確認チェックは引き続き非公開とし、リンク学習の提出だけを管理者へ表示する。

- `GET /api/admin/announcements/{id}/learning-progress?page=1&per_page=20`：管理者のみ。`tracking_status`（tracked/not_tracked）、`target_count`、`completed_count`、`items`、`total`、`page`、`per_page`。
- 対象は配信時点で学習中の学習者。管理者と削除済みを除き、その後の学習状況変更で人数を変えない。完了はリンクから開始した全問提出がサーバーで確定した人数（1人1件として集計）。
- items：`recipient_id`、`user_id`、`name`、`status`（not_started/in_progress/completed）、`completed_at`、`latest_completed_run_id`。後から再学習中になっても過去の完了は維持。
- `GET /api/admin/announcements/{id}/learning-runs/{run_id}`：管理者のみ。お知らせと完了回の対応を検査。`run_id`、`name`、`completed_at`、`units`（出題単位ごとの`question`、blank_idをキーにした`answers`、採点済み`results`）。
- 採点と完了の記録は学習更新と同じトランザクション。クライアント側の確認チェックの完了通知が失敗しても提出記録は失われない。
- 導入前の配信はnot_trackedで人数はnull。対象0人の新規配信はtracked・0/0。未完了回や別のお知らせのrunは404、学習者の管理API利用は403。
- DBは`d5a9b2c3e678`が必要。確認用DBでのみ適用・検証し、本番DBへの適用は別途運用作業。


## お知らせの表示期間・削除済みと復元（2026-10-28追加）

- `POST /api/admin/announcements`：任意のstarts_at（空は即時）と既存のexpires_at（空は期限なし）を受け取る。両方とも時差指定が必要。終了は開始より後で、登録時は現在より後。保存前にUTCへ正規化。
- 管理者の返却項目にstarts_at/deleted_at/published_at/version/statusを追加。statusはscheduled/published/expired/deleted。学習者一覧・直接リンク・チェック操作は開始前、終了以降、削除済みを404/非表示にする。
- `GET /api/admin/announcements?deleted=true&page=1`：削除済みだけを削除日時の降順で返す。既定falseは登録済みだけ。
- `DELETE /api/admin/announcements/{id}?version=N`：204のまま論理削除。versionは旧クライアント互換で省略可、新画面は必ず送る。
- `POST /api/admin/announcements/{id}/restore`：JSON `{version:N}`。本文・期間・チェック・学習結果を保持して復元し、更新後のお知らせを返す。
- 変更APIは管理者・trusted Origin必須。更新競合は409、期間不正は422。
- 予約の集計は初回公開処理までtracking_status=scheduledで人数NULL。期間中に公開されなかった配信・未公開の削除済みはnot_published。配信対象を0人と推測しない。
- 公開済みの予約変更・削除復元でも確定対象や完了人数は保持。
- ホームと詳細は30秒ごと・画面復帰時・取得済みお知らせの終了時に再取得し、画面を開いたままでも開始・終了を反映する。
- 新しいDB版e6b0c3d4f789が必要。

## 4. 相互採点（F34）

### 模擬試験の中で答える
- `POST /api/answers` に `mock_exam_id` を付けると、模擬試験の中の答えとして保存する（`answer_logs.mock_exam_id`）。担当Dの受験画面で使う
- 公開している模擬試験の、その模擬試験に入っている大問だけ（それ以外は 404・400）
- 短文記述は自己採点させず、採点待ち（`is_correct` が null）で保存する。応答の `results[].is_correct` も null。穴埋めは今までどおり自動で採点する
- `mock_exam_id` を付けたときは、`reveal_only`・`self_judged` を送れない（422）

### 採点者が判定する（S08）
- `GET /api/peer-reviews/assigned?status=all|pending|reviewed&kind=all|short_answer|experience&page&per_page`：自分が採点者の答え。答えた人の名前は出さない。自分の答えは出ない。管理者は全部
- `GET /api/peer-reviews/pending-count`：まだ判定していない数
- `POST /api/peer-reviews`：`{"answer_log_id" か "experience_answer_id", "mock_exam_id", "is_correct", "comment"}`。短文記述は `answer_logs.is_correct` も更新する。その答えの採点者（または管理者）でなければ 403、自分の答えは 400、その模擬試験の答えでなければ 400
- 採点者：答えた人ごとの採点者（下）を決めていればその人、決めていなければ `mock_exams.reviewer_user_id`

### 答えた人ごとに採点者を決める（管理者）
- `GET /api/admin/mock-exams/{mock_exam_id}/reviewer-assignments`：`default_reviewer`（模擬試験の採点者）、`examinees`（答えた人と、もう決めた人。`answer_count`・`pending_count`・`reviewer`。`reviewer` が null なら既定の採点者）、`candidates`（採点者にできる人＝利用中のユーザ全員）
- `PUT /api/admin/mock-exams/{mock_exam_id}/reviewer-assignments`：`{"assignments": [{"examinee_user_id": 2, "reviewer_user_id": 3}]}`。`reviewer_user_id` を null にすると割り当てを外す。本人を採点者にはできない（422）。保存後の一覧を返す


## 2026-10-28 模擬試験作成の拡張

- 管理者の一覧・作成・更新に`exam_stage`（1／2、旧クライアントの省略時は2）と`sections`を追加する。
- `sections`は`[{key: "main" | "morning" | "afternoon", time_limit_minutes: 135, items: [{question_id: 1, experience_format_id: null}, null, {question_id: null, experience_format_id: 2}]}]`。nullは未選択の下書き枠。各部は固定の問題数上限なし、時間1〜480分。1級1次だけ午前・午後、他はmain。公開時は未選択不可。同じ出題元の重複・級違いを拒否する。
- `time_limit_minutes`は合計時間、`question_ids`は通常問題だけを並べた互換フィールド。sectionsを送った場合はサーバーで導出する。旧形式の入力も受け付ける。
- 1次では現状の2次専用問題を流用させない。部・時間・名前の下書き保存に対応する。
- 採点者割り当てGETは学習中の学習者も回答前から返す。`candidates`に`role`・`is_studying`、レスポンスに`updated_at`を追加する。
- 採点者割り当てPUTに`expected_updated_at`を追加し、新画面は必ず送信する。競合は409。旧クライアントの省略は互換のため許容する。自己指定は422。既存の割り当て解除（null）・部分更新は維持する。
- 詳細は[模擬試験の作成と採点者](mock-exam-builder-and-reviewers.md)を参照。

### 2026-10-28 小問・ペア・公開・終了通知

- `sections[].items[].sub_question_number`で小問1つを指定できる。省略・nullは大問全体。同一親の別小問を許可し、大問全体との重複・存在しない小問を拒否する。互換question_idsは親IDを重複排除する。
- 採点者割り当てPUTの`admin_fallback: true`で未割当者を操作中の管理者へ戻す。`is_published`を同時送信でき、ペアと公開を原子的に保存する。
- `PATCH /api/admin/mock-exams/{id}/publication`: `{is_published, expected_updated_at}`。ペア・回答を保持する。未選択の問題があれば公開不可。
- `GET /api/mock-exams`: 公開中の模試・部・時間・本人の受験状態。
- `POST /api/mock-exams/{id}/attempts`: `{section_key}`。同じ本人・部は同じ受験を返す。
- `GET /api/me/mock-exam-attempts/{attempt_id}`: 本人の問題・保存済み回答・期限・version。正答を含めない。
- `PUT /api/me/mock-exam-attempts/{attempt_id}`: `{version, answers}`。answersは単位番号→空欄IDまたは経験記述の欄番号→文字列。
- `POST /api/me/mock-exam-attempts/{attempt_id}/finish`: 同じ形式。終了と回答確定を同一トランザクションで実施。繰り返し終了しても履歴を重複作成しない。期限後の送信は採用しない。
- 採点待ちAPIをホーム通知に使う。通知取得時に期限切れの受験も確定する。学習者には担当分だけ、管理者には全員分を返す。回答者の氏名は管理者だけに返し、自分の回答には`can_review: false`を返す。
- 入力エラーは模試用の日本語案内にし、問題番号・試験時間・ペアなど、直す場所を表示する。

### 最新mainのF32との統合

`exam_type=first/second`と模試の`exam_stage=1/2`を照合し、対応する級・種別の問題だけを模試に選択できる。一次択一の登録・選択・自動採点は最新mainの実装を使用する。上記の「一次は未対応」という段階の制限は解除する。Alembicは`c0d4e8f2a567`で分岐を統合し、`d1e5f9a3b678`で既存DBの択一用CHECK制約を修正する。

### 管理者向け模擬試験の受験状況・結果（2026-10-28）

- `GET /api/admin/mock-exams/participation`: 公開中の各模試について`studying_count`、`completed_count`、`started_count`。現在の有効な学習中の学習者だけを対象とし、全ての部の終了を完了とする。
- `GET /api/admin/mock-exams/{exam_id}/results?page=1`: 模試名・上記人数・利用者一覧（20人/ページ）。`sections[].status`は`not_started`／`in_progress`／`completed`。学習中以外も閲覧可能だが人数には含めない。
- `GET /api/admin/mock-exams/{exam_id}/results/{user_id}`: 提出済みの部と受験時の問題・小問・画像・回答・正誤・採点コメント。未提出の部は返さない。個人学習の記述は未判定。
- 上記は全て管理者限定。未認証401、学習者403、対象なし404。結果画面は`/admin/mock-exam-results?exam={exam_id}`。既存テーブルを参照しDB変更なし。

### mainの一次専用テーブルと模試の接続

- `GET /api/admin/mock-exams/first-question-sources?page=1`：一次問題を既存選択UI向けの形式で返す。100件ずつ、`has_more`で継続。管理者専用で、問題・選択肢・正答・解説・実施時期・画像を含む。
- 模試の`sections[].items[]`は、二次の`question_id`、一次の`first_exam_question_id`、`experience_format_id`のいずれか1つを指定する。小問番号は二次だけ。級・試験区分・重複を検証する。
- 一次受験の表示データは既存の`kind=question`に`first_exam_question_id`を加え、元テーブルを識別する。一次と二次で同じ数値IDがあっても混同しない。選択肢に番号を付け、終了時にmainの`first_exam_answer_logs`へ1～4で保存する。正答は終了後だけ公開する。
- `GET /api/mock-exams/first-questions/{id}/image`：ログイン必須。専用問題に保存された図だけをdata/imagesから返す。任意パス・リンクへのアクセスは許さない。
- 管理者の人数・結果APIは一次も同じ操作で利用できる。一次の正誤は受験終了時の記録から表示する。

### ホームの個人採点用の模擬問題

- `GET /api/mock-exams?individual=true`：公開済みの作成済み模試だけを返し、個人採点の再開・完了状態と`grading_mode=individual`を返す。省略時は従来どおり配信分の状態と設定モード。
- `POST /api/mock-exams/{id}/attempts`の`individual: true`はホームの個人採点を開始・再開する。省略時は配信分。区分を分けて保存し、既存回答・タイマー・作成時のモードを書き換えない。非公開の模試は開始不可。
- 受験の保存・終了は従来の本人用APIとversion検知を継続する。個人採点の終了でペア通知・配信お知らせの完了を作らない。正答・解説は終了後だけ返す。管理者結果APIではsections[].purposeでassigned／personalを区別する。

### お知らせ経由のホーム模試と採点フィードバック

- `GET /api/mock-exams?assigned_only=true`：有効なお知らせに紐付く公開模試だけを返す。ホーム上部で使用し、`individual=true`の個人用カタログとは独立する。
- `POST /api/peer-reviews/batch`：`reviews[]`に短文または経験記述のID・mock_exam_id・is_correct・commentを指定し、まとめて採点する。`check_version=true`と読み込み時の`expected_reviewed_at`（未採点はNULL）を指定する。重複回答は422、権限なし403、自分の回答400、競合409。一件の失敗でも全件ロールバックし、sent_countを成功時だけ返す。既存の一件採点APIも維持する。
- 本人のフィードバックの一覧と確認は、送信単位の `/api/peer-reviews/feedback-deliveries`（下の「フィードバックの送信単位」）を使う。
- 画面は`/peer-reviews`（一括採点）、`/mock-feedback`（本人フィードバック）。ユーザ名は既存方針に沿い管理者の採点一覧だけで表示する。

### 管理者の問題別フィードバック（Issue #298）

- `GET /api/mock-exams?assigned_only=true&include_expired=true` は配信済み公開模試に `delivery_status`（active/expired）、`delivery_expires_at` を返す。期限内の配信を優先する。
- `GET /api/admin/mock-exams/{exam_id}/results/{user_id}` の各部に `attempt_id`、各出題単位に `unit_index`・`grading_items`・`model_answer`・`feedback` を返す。
- `POST /api/admin/mock-exams/{exam_id}/results/{user_id}/feedback` は `items: [{attempt_id, unit_index, comment, expected_reviewed_at, grades}]` を一括保存する。コメントは任意・500文字以内。既存の記述採点と同じ権限・楽観ロックを利用し、1件でも不正なら全件ロールバックする。
- 本人のフィードバック一覧（送信単位）は問題単位の記録も返す。確認は送信ごとにまとめて行い、読み込んだ採点日時との比較で古い確認を拒否する。

### フィードバックの送信単位（Issue #304）

- `GET /api/peer-reviews/feedback-deliveries?page=1&unread_only=false`：本人宛の送信単位を20件ずつ取得。各項目にdelivery_id・mock_exam_title・reviewed_at・question_count・unread_count。全体の未確認件数も送信単位で返す。
- `GET /api/peer-reviews/feedback-deliveries/{delivery_id}`：本人宛の問題別フィードバック。部・問題順で返す。所有しないIDは404。
- `POST /api/peer-reviews/feedback-deliveries/{delivery_id}/seen`：itemsにkind・id・expected_reviewed_atを全件指定。全件一致した場合のみ1トランザクションで確認済みにする。古い確認は409、所有しないIDは404。
- `GET /api/admin/announcements?linked_only=true&linked_status=published`：配信された通常問題リンクを期限内(published)／期限切れ(expired)／両方(all)で絞り込み、20件ずつ返す。既存の管理者一覧APIは省略時の挙動を維持する。

### 経験記述の問題用紙（Issue #307）

経験記述フォーマットの登録・更新に任意のdocumentを追加。introduction、overview_title、overview_instruction、notice、question1_title、question1_instruction、question2_title、question2_instructionを持つ。見出しは100文字、その他は4000文字以内。sections[].groupはoverview/question1/question2または未指定。従来のlabel・hint・max_charsの意味は維持する。

フォーマットと回答のAPIは最大30欄まで。回答済みフォーマットの欄数変更は400、更新日時の競合は従来どおり409。既存JSONへの保存であり、DB移行は不要。学習者向けフォーマット・経験記述の回答にもdocumentを返す。模試の受験スナップショットにも保存し、過去の受験は書き換えない。

### 管理者採点画面の補助情報（Issue #338）

`GET /api/admin/mock-exams/{exam_id}/results/{user_id}` に追加情報を返す。既存項目は保持する。

- attempt_statuses：部ごとのkey、purpose（assigned/personal）、status（not_started/in_progress/completed）。途中の解答本文は引き続き返さない。
- sections[].units[].answers[].answer_log_id：二次の配信回答に対応する解答履歴ID。個人学習・一次問題・対応する履歴がない場合はNULL。管理者向けの既存権限を維持する。

フロントは追加情報がない旧レスポンスでも動作する。送信前確認はフロント内で行い、確定時のみ従来と同じ `POST .../feedback` に同じDTOを送る。経験記述を欄別の判定へ変更しない。DB移行は不要。
