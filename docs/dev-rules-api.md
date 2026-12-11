# 開発ルール・API設計（案）

Oct 8, 2026

> **変更履歴**
> - 2026-10-30 1章のフォルダ構成の図を今のリポジトリに合わせた（構成の考え方は変えていない）
> - 2026-10-09 学習期間のAPIを試験日のAPIに変更（要件定義F13の変更に合わせる）。削除の方針を決定事項に追加
> - 2026-10-09 分野の管理API（F17）を4本追加。計35本に
> - 2026-10-13 ユーザと問題の削除を論理削除にし、復元APIを2本追加。計37本に。決定事項の「削除の方針」を変更
> - 2026-10-13 出題（`/api/filters`・`/api/quiz-sessions`）に小分類・問題の形式・小問の項目を追加。今ある項目は変えていない
> - 2026-10-13 小分類の管理APIを5本追加（計42本）。採点に `sub_question_number`（小問ごとの採点）を追加
> - 2026-10-13 問題の管理（一覧・詳細・登録・編集）に分類と小問を追加。今の画面が送らない項目は、編集で今の値を残す。大分類だけを変えると小分類は外れ、確認状態は未確認に戻る。大分類が空の問題の分野名は「未分類」
> - 2026-10-14 5章に問題の登録・編集と小分類の例を追加し、解答の例に `sub_question_number` と全体の `is_correct` を追加。6章に分類と小問の決定事項を追加（APIの形は変えていない）
> - 2026-10-14 問題・ユーザ・試験日の取得と保存に `version`（更新回数）を追加。編集の保存で送ると、ほかの人が先に保存していたときに409を返す。送らなければ今までどおり


要件定義案の技術構成（React + TypeScript / Python + FastAPI / SQLite）を前提に、フォルダ構成・開発ルール・APIを決める。

## 1. フォルダ構成

画面・サーバー・設計書を1つのリポジトリにまとめ、問題データとDBは `data/` に分けてGitに入れない。

```
sikenbenkyou/
├── README.md              # 起動手順と全体の説明
├── AGENTS.md              # このリポジトリで作業するときの決定事項（AI向け）
├── .gitignore             # data/、*.pdf、*.db、*.csv、.env、会社の画像素材を除外
├── .env.example           # 環境変数の見本（本物の .env は入れない）
├── .github/workflows/     # GitHub Actions（テスト・依存の確認。今は止めている）
├── .vscode/               # VS Code の推奨設定・起動設定
├── docs/
│   ├── requirements.md    # 要件定義（第1期）
│   ├── requirements-phase2.md # 要件定義（第2期の追加分）
│   ├── dev-rules-api.md   # この資料（開発ルール・API設計）
│   ├── design/            # 設計書：システム構成、DB、画面遷移、処理フロー、機能ごとの設計
│   ├── manual/            # 負荷テストと復元テストの結果
│   ├── import/            # 問題CSVの作り方と、形の見本（samples/、中身はダミー）
│   ├── deployment/        # 画面のURL一覧
│   └── screenshots/       # ダミーデータで動かした画面
├── frontend/              # React + TypeScript（Vite）
│   ├── src/
│   │   ├── main.tsx       # 起動点
│   │   ├── App.tsx        # 開発用プレビュー（?preview=）と本番の画面（LiveApp）の切り替え
│   │   ├── LiveApp.tsx    # 本番の画面のルーティングとログイン確認
│   │   ├── api/           # APIを呼ぶ関数（画面から直接fetchしない）
│   │   ├── types/         # APIの入出力の型
│   │   ├── components/    # 共通部品（ヘッダー、問題カード、グラフ、お知らせ）
│   │   ├── pages/
│   │   │   ├── learner/   # S01〜S07、問題閲覧、模擬試験の受験
│   │   │   └── admin/     # A01〜A11、問題の追加・編集、模擬試験の採点・結果
│   │   ├── hooks/         # 画面をまたいで使う処理（条件を指定した問題の読み込みなど）
│   │   ├── navigation/    # 画面のURLと移動
│   │   ├── experience/    # 経験記述の用紙のひな形と編集の処理
│   │   ├── styles/        # 画面ごとのCSS（theme.css に色などの共通の値）
│   │   └── utils/         # 和暦の表示などの小さな関数
│   ├── scripts/           # 開発サーバーの起動補助と、画面の単体テスト（tests/*.mjs）
│   └── public/            # 静的ファイル（会社のロゴ・キャラクターの画像は Git に入れない）
├── backend/               # Python + FastAPI
│   ├── app/
│   │   ├── main.py        # 起動点
│   │   ├── core/          # 設定、パスワードの暗号化、送信元の確認、セキュリティヘッダー
│   │   ├── db/            # DB接続、SQLiteの設定
│   │   ├── models/        # テーブル定義（SQLAlchemy）
│   │   ├── schemas/       # APIの入出力の型（Pydantic）
│   │   ├── routers/       # APIの入口（auth, quiz, answers, admin など）
│   │   └── services/      # 処理の中身（採点、出題、集計、模擬試験、相互採点）
│   ├── migrations/        # DBの変更履歴（Alembic）
│   ├── scripts/           # バックアップ・完全削除・管理者の作成・CSVの取り込みなどのコマンド
│   │   └── windows/       # タスクスケジューラから呼ぶバッチ（backup.bat・purge.bat）
│   ├── tests/             # pytest（引数なしで全部流すと並列で実行）
│   └── docs/              # バックエンドの機能ごとのメモ
├── pdf_tools/             # 問題PDFをCSV・画像にする単体のツール
├── scripts/               # 画面確認の記録（tests/evidence）など
└── data/                  # Gitに入れない：app.db、問題の画像（images/）、バックアップ、取り込み用のファイル
```

- `routers/` は受け取って返すだけにし、採点や変換などの処理は `services/` に書く。保守担当者が「どこを直せばよいか」を探しやすくなる
- 画面のID（S01、A05など）をファイル名の頭に付けると、設計書とコードの対応が分かりやすい（例：`S04QuizPage.tsx`）

## 2. 開発ルール

mainは常に動く状態に保ち、変更は必ずブランチ→PR→レビューを通して入れる。

### ブランチ

- `main`：動く状態だけを置く。直接pushは禁止
- 作業用のブランチはmainから切り、名前に種類と機能IDを入れる
  - 機能：`feature/F04-random-quiz`
  - 不具合の修正：`fix/F06-explanation-null`
  - 設計書・資料：`docs/db-design`
- 1ブランチは1機能、1〜2日でPRを出せる大きさにする

### コミットメッセージ

「種類: 内容（機能ID）」の形で、日本語で書く。例：`feat: ランダム出題APIを追加（F04）`

| 種類 | 使うとき |
|---|---|
| feat | 機能の追加 |
| fix | 不具合の修正 |
| docs | 設計書・マニュアル・README |
| refactor | 動きを変えない書き換え |
| test | テストの追加・修正 |
| chore | 設定やライブラリの更新 |

### PRとレビュー

- PRには「何をしたか・なぜか・確認方法・画面があればスクリーンショット」を書く
- 作った人以外の1人以上が承認したら、PR管理担当がmainへ反映する
- レビューは依頼から半日以内に返す。反映方法はsquash merge（履歴を1PR=1コミットにまとめる）
- APIやDBの形を変えるPRでは、同じPRで `docs/design/` も更新する

### コードの書き方

| 対象 | ルール |
|---|---|
| 整形・チェック | 画面はESLint + Prettier、サーバーはRuff。保存時に自動整形し、エラーが出たままPRを出さない |
| Pythonの名前 | 変数・関数はsnake_case、クラスはPascalCase |
| TypeScriptの名前 | 変数・関数はcamelCase、コンポーネントと型はPascalCase |
| DBとAPIの名前 | テーブル名・項目名・JSONのキーはすべてsnake_case（例：`question_id`） |
| コメント | 日本語でよい。「何をしているか」より「なぜそうしたか」を書く |

### データと秘密情報

- 問題PDF、変換後のCSV、DBファイルは `data/` に置き、Gitには入れない
- 問題文や正答をチャットや外部のAIサービスに貼り付けない（社外持ち出し禁止）
- パスワードや鍵は `.env` に書き、Gitには `.env.example`（中身は空欄）だけ入れる
- テストや画面のサンプルには、本物の問題ではなく自作のダミー問題を使う

### 日々の進め方

- 朝9:00に10分の朝会（昨日やったこと・今日やること・困っていること）
- 30分詰まったらチームに相談し、それでも解決しなければ担当部署に相談する
- タスクは1機能を1タスクとして管理し、ブランチ名とPRに機能IDを入れる
- 「完了」は、動く・レビュー済み・mainに反映済み・設計書を更新済み、の4つがそろった状態

## 3. API設計の共通ルール

正答は出題時に画面へ送らず、採点と選択肢のシャッフルはすべてサーバー側で行う。

| 項目 | ルール |
|---|---|
| URL | すべて `/api` で始める。管理者専用は `/api/admin` で始める |
| データ形式 | JSON。キーはsnake_case。日時は `2026-10-19T09:00:00+09:00` の形式 |
| 年度 | DBとAPIでは西暦の年度（例：2023）で持ち、画面で和暦（R5）に変えて表示する |
| 認証 | ログインに成功すると、サーバーがトークンをCookie（HttpOnly）に入れる。画面側でトークンを保存しない |
| 権限 | `/api/admin` は管理者だけが使える。学習者が呼ぶと403を返す |
| 一覧の取得 | `?page=1&per_page=20` で分けて取る。絞り込みもクエリで渡す |
| エラー | `{"detail": "メッセージ"}` の形で返す（FastAPIの標準） |
| 仕様書 | FastAPIが自動で作る `/docs` の画面を正とする。この資料は最初の合意用 |

| ステータス | 意味 |
|---|---|
| 200 / 201 | 成功 / 登録成功 |
| 400 | 内容がおかしい（CSVの列不足など） |
| 401 | ログインしていない |
| 403 | 権限がない |
| 404 | 対象がない |
| 409 | ほかの人が先に保存した（編集画面を開いた時点の `version` が今と違う）。再読み込みしてから編集し直す |
| 422 | 入力の型が違う（FastAPIが自動で返す） |

## 4. API一覧

ログイン関係と学習者向けが9本、管理者向けが33本の計42本。「機能」列は要件定義案の機能ID。

| メソッド | パス | 内容 | 使う人 | 機能 |
|---|---|---|---|---|
| POST | `/api/auth/login` | ログイン | 全員 | F01 |
| POST | `/api/auth/logout` | ログアウト | 全員 | F01 |
| GET | `/api/auth/me` | ログイン中のユーザと権限 | 全員 | F01 |
| GET | `/api/filters` | 出題条件の選択肢（級・年度・分野の一覧。分野は表示順に並べる。問題がある小分類の一覧 `subfields` も返す） | 学習者 | F04 |
| POST | `/api/quiz-sessions` | 条件に合う問題をランダム順・選択肢シャッフル済みで返す。間違えた問題だけも選べる。小分類・形式でも絞り込め、小問も返す | 学習者 | F04, F05, F06, F12 |
| POST | `/api/answers` | 解答を採点し、正誤・正答・解説を返す。履歴にも保存する。`sub_question_number` を指定すると、その小問の空欄だけを採点・記録する（省略すると大問の空欄を全部） | 学習者 | F06, F10 |
| GET | `/api/questions/{question_id}/images/{question_image_id}` | 問題の図（出題の `images` の `url`）。削除済みの問題の図は404 | 学習者 | F04 |
| GET | `/api/blank-images/{blank_image_id}` | 解答の図（採点の結果の `images` の `url`）。削除済みの問題の図は404 | 学習者 | F06 |
| GET | `/api/me/progress` | 自分の分野別正答率と解いた問題数 | 学習者 | F11 |
| GET | `/api/exam-dates/next` | 今日以降で一番近い試験日と残り日数（なければ `null`） | 学習者 | F13 |
| POST | `/api/reports` | 問題の誤りを報告する | 学習者 | F14 |
| GET | `/api/admin/users` | 利用者一覧（`?deleted=true` で削除済みのみ） | 管理者 | F02 |
| POST | `/api/admin/users` | ユーザ登録。削除済みと同じメールアドレスなら、そのユーザを復元して入力内容で上書きする | 管理者 | F02 |
| PUT | `/api/admin/users/{user_id}` | ユーザ編集。`version` を送ると、ほかの人が先に保存していたら409 | 管理者 | F02 |
| DELETE | `/api/admin/users/{user_id}` | ユーザ削除（論理削除）。その人のログイン状態も消す | 管理者 | F02 |
| POST | `/api/admin/users/{user_id}/restore` | 削除済みのユーザを復元する | 管理者 | F02 |
| POST | `/api/admin/users/{user_id}/reset-password` | パスワードのリセット | 管理者 | F02 |
| GET | `/api/admin/questions` | 問題一覧。級・年度・分野・解説の有無で絞り込む（`?deleted=true` で削除済みのみ）。小分類（`subfield_id`）・分類の確認状態（`classification_status`）・形式（`question_type`）でも絞り込める | 管理者 | F07, F08 |
| GET | `/api/admin/questions/{question_id}` | 問題1件（空欄・正答・選択肢・解説を含む）。小分類・形式・確認状態・迷った理由・小問も返す | 管理者 | F07 |
| PUT | `/api/admin/questions/{question_id}` | 問題の編集。分類（`subfield_id`・`question_type`・`classification_status`・`classification_note`）と小問（`sub_questions`、空欄の `sub_question_number`）は、送られてきたときだけ変え、送られてこなければ今の値を残す。`version` を送ると、ほかの人が先に保存していたら409 | 管理者 | F07 |
| DELETE | `/api/admin/questions/{question_id}` | 問題の削除（論理削除） | 管理者 | F07 |
| POST | `/api/admin/questions/{question_id}/restore` | 削除済みの問題を復元する | 管理者 | F07 |
| PUT | `/api/admin/questions/{question_id}/explanations` | 空欄ごとの解説をまとめて更新 | 管理者 | F08 |
| GET | `/api/admin/fields` | 分野の一覧（表示順に並べる） | 管理者 | F17 |
| POST | `/api/admin/fields` | 分野の追加 | 管理者 | F17 |
| PUT | `/api/admin/fields/{field_id}` | 分野の名前・表示順の変更 | 管理者 | F17 |
| DELETE | `/api/admin/fields/{field_id}` | 分野の削除。問題が残っている分野は400を返す | 管理者 | F17 |
| GET | `/api/admin/subfields` | 小分類の一覧（大分類・小分類の表示順。`?field_id=` で大分類を絞る） | 管理者 | F17 |
| POST | `/api/admin/subfields` | 小分類の追加（大分類・テーマ・名前・表示順） | 管理者 | F17 |
| PUT | `/api/admin/subfields/{subfield_id}` | 小分類の変更。問題が使っている小分類は、別の大分類へは移せない | 管理者 | F17 |
| PUT | `/api/admin/subfields/order` | 1つの大分類の中での小分類の並び替え | 管理者 | F17 |
| DELETE | `/api/admin/subfields/{subfield_id}` | 小分類の削除。問題が使っている（削除済みの問題を含む）小分類は400を返す | 管理者 | F17 |
| GET | `/api/admin/learners/{user_id}/answers` | 1人の学習者の分野別正答率と解答履歴（いつ・どの問題に・何と答えたか・正誤） | 管理者 | F11 |
| GET | `/api/admin/exam-dates` | 試験日の一覧 | 管理者 | F13 |
| POST | `/api/admin/exam-dates` | 試験日の登録 | 管理者 | F13 |
| PUT | `/api/admin/exam-dates/{exam_date_id}` | 試験日の編集。`version` を送ると、ほかの人が先に保存していたら409 | 管理者 | F13 |
| DELETE | `/api/admin/exam-dates/{exam_date_id}` | 試験日の削除 | 管理者 | F13 |
| GET | `/api/admin/reports` | 修正報告の一覧（`?status=open` で未対応のみ） | 管理者 | F14 |
| PATCH | `/api/admin/reports/{report_id}` | 修正報告を対応済みにする | 管理者 | F14 |

図の登録は、ファイルを `data/images` に新しい名前（ランダムな名前）で保存し、DB にはその場所を入れる。ファイルの種類は拡張子ではなく中身の先頭で見分ける。削除済みの問題の図は、足す・名前を変える・外すことができない（404）。

F03（過去問のDB化）はDBそのもの、F15・F16（WANT）は実装が決まってから追加する。

## 5. 主なAPIのリクエストとレスポンス例

画面とサーバーを並行して作れるよう、出題・解答・取り込みの形を先に決める。例の問題文はダミー。

### 出題：POST /api/quiz-sessions

`mode` は `random`（通常）か `wrong_only`（間違えた問題だけ）。返す内容に正答は入れない。選択肢のない問題（記入式）は `choices` が `null` になる。

リクエスト

```json
{
  "grade": 2,
  "years": [2022, 2023],
  "fields": ["土工"],
  "mode": "random",
  "count": 10,
  "subfield_ids": [12],
  "question_types": ["fill_in"]
}
```

- `subfield_ids`（小分類）と `question_types`（`fill_in`／`short_answer`／`correction`）は省略できる。空なら絞り込まない
- 年度ごとの同じ分野の問題だけを出すときは、`years` と `fields`（または `subfield_ids`）を1つずつ指定する
- 大分類が決まっていない問題（未分類）も出題する。そのときの `field` は `"未分類"`

レスポンス

```json
{
  "questions": [
    {
      "question_id": 123,
      "grade": 2,
      "year": 2023,
      "field": "土工",
      "text": "（ダミー）次の文章の（イ）・（ロ）に当てはまる適切な語句を答えなさい。",
      "images": [{ "label": "図1", "url": "/api/questions/123/images/7" }],
      "blanks": [
        { "blank_id": 456, "label": "イ", "choices": ["密度", "含水比", "粒度", "強度"], "sub_question_number": 1 },
        { "blank_id": 457, "label": "ロ", "choices": null, "sub_question_number": 2 }
      ],
      "subfield": "盛土",
      "question_type": "fill_in",
      "sub_questions": [
        { "number": 1, "text": "（ダミー）盛土の締固めでは、{{イ}}を管理する。" },
        { "number": 2, "text": "（ダミー）締固めには{{ロ}}を使う。" }
      ]
    }
  ]
}
```

- `subfield`・`question_type`・`sub_questions`・空欄の `sub_question_number` は、分類と小問のために足した項目（2026-10-13）。今の画面は使わない
- 小問に分けた問題では、`text` は前文で、空欄は `sub_questions` の `text` にある。小問に分けていない問題では `sub_questions` は空で、`text` に問題文の全体が入る

### 解答：POST /api/answers

1問の空欄をまとめて送り、空欄ごとの結果を返す。解説が未登録なら `explanation` は `null`。

リクエスト

```json
{
  "question_id": 123,
  "answers": [ { "blank_id": 456, "answer": "含水比" } ]
}
```

レスポンス

```json
{
  "results": [
    { "blank_id": 456, "is_correct": true, "correct_answer": "含水比", "explanation": null }
  ],
  "is_correct": true
}
```

- 全体の `is_correct` は、採点した空欄がすべて正解のとき `true`
- 送られなかった空欄は無解答（不正解）として記録する
- 画面では大問の空欄をすべて答えてから、まとめて送る（小問ごとに送らない）。そのため画面は `sub_question_number` を送らない
- `sub_question_number`（小問の番号）を付けると、その小問の空欄だけを採点・記録する。ほかの小問の空欄は無解答として記録しない。ない番号を指定すると404
- 自己採点（短文記述・誤りを正すの問題だけ。2026-10-16 追加、どちらも省略可）
  - `"reveal_only": true`：履歴に残さずに正答・解説・図だけを返す。`is_correct` は自動判定の参考値で、画面では使わない
  - 空欄ごとの `"self_judged": true / false`：答えを見た利用者が選んだ正誤。その値を `is_correct` として履歴に残す。送った空欄すべてに付ける（一部だけなら400）
  - ほかの形式の問題に付けると400。`reveal_only` と `self_judged` を同時に送ると422

### 採点ルール

採点はサーバー側（`services/`）だけで行い、画面側では判定しない。

- 選択式（choicesあり）：選んだ語句が正答と一致すれば正解
- 記入式（choicesがnull）：入力と正答の両方から空白を取り除き、全角・半角をそろえて（UnicodeのNFKC正規化）から比べる。正答か別解のどれかと一致すれば正解
- 別解は空欄ごとに複数登録できる（管理画面A04とCSVの `alt_answers`）
- 無解答（空欄のまま）は不正解として履歴に残す
- 短文記述・誤りを正すは、上の `self_judged` を送れば利用者の自己採点を正誤にする（送らなければ記入式と同じ自動採点）

### 問題の登録・編集：POST /api/admin/questions、PUT /api/admin/questions/{question_id}

分類と小問の項目は省略できる。今の画面（A03・A04）はこれらを送らない。

リクエスト（小問に分けた問題の例）

```json
{
  "grade": 1,
  "year": 2023,
  "number": 2,
  "field_id": 3,
  "text": "（ダミー）盛土について、次の問いに答えなさい。",
  "images": [{ "label": "図1", "image_path": "images/R5_1級_問題2_図1.png" }],
  "blanks": [
    { "label": "イ", "correct_answer": "含水比", "alt_answers": [], "choices": null, "sub_question_number": 1 },
    { "label": "ロ", "correct_answer": "ローラ", "alt_answers": [], "choices": null, "sub_question_number": 2 }
  ],
  "subfield_id": 12,
  "question_type": "fill_in",
  "classification_status": "checked",
  "classification_note": null,
  "sub_questions": [
    { "number": 1, "text": "（ダミー）盛土の締固めでは、{{イ}}を管理する。" },
    { "number": 2, "text": "（ダミー）締固めには{{ロ}}を使う。" }
  ]
}
```

| 項目 | 内容 |
|---|---|
| `field_id` | 大分類。`null` なら未分類（一覧・出題・成績では分野名が `"未分類"`、成績の `field_id` は `null`） |
| `subfield_id` | 小分類。`field_id` の大分類に属するものだけ指定できる。大分類が `null` なら付けられない |
| `question_type` | `fill_in`（穴埋め）／`short_answer`（記述）／`correction`（誤りを正す）。新規で省略すると `fill_in` |
| `classification_status` | `unchecked`（未確認）／`checked`（確認済み）／`needs_review`（要確認）。新規で省略すると `unchecked` |
| `classification_note` | 分類で迷った理由など（2000字まで） |
| `sub_questions` | 小問の番号（1〜50、重複不可）と文。空欄は `{{イ}}` の形で書く |
| 空欄の `sub_question_number` | どの小問の空欄か。`sub_questions` を送るときは、その中にある番号にする |
| `version` | 編集画面を開いた時点の更新回数（取得で返る値）。今の値と違えば409で保存しない。省略すると比べない |

編集（PUT）での決まり

- 分類・形式・確認状態・メモ・小問は、送られてきた項目だけ変える。送られなければ今の値を残す（初期値に戻さない）
- 小分類を送らずに大分類だけを変えると、前の大分類の小分類は外れ、確認状態は（送られていなければ）`unchecked` に戻る
- 空欄の `sub_question_number` を省略すると、その空欄の小問は今のまま
- `sub_questions` を送ると、一覧にない小問は消す。空欄が残っている小問は消せず400を返す（先に空欄を別の小問へ移す）
- 本文と小問の文にある `{{記号}}` と、空欄の一覧の記号は過不足なく一致させる。小問のある問題を今の画面で編集すると前文だけが送られてくるので、DBにある小問の文も含めて照合する

### 小分類：/api/admin/subfields

小分類は大分類（分野）の下に属する。級の区別はなく、1級と2級で同じ分類を使う。

リクエスト（POST・PUT）

```json
{ "field_id": 3, "theme": "（ダミー）盛土の施工", "name": "締固め", "display_order": 0 }
```

レスポンス（1件）

```json
{ "subfield_id": 12, "field_id": 3, "field": "土工", "theme": "（ダミー）盛土の施工", "name": "締固め", "display_order": 0 }
```

- `theme` は問題集のテーマ名など、小分類をまとめて見せる見出し
- 同じ大分類の中で同じ名前は登録できない（400）
- 一覧（GET）は `?per_page=` の初期値が100（最大500）。小分類は100個ほどなので、1回で取れる
- 並び替え（PUT `/order`）は `{ "field_id": 3, "subfield_ids": [12, 10, 11] }` のように、その大分類の小分類を全部、上から順に送る。一覧と合わなければ409
- 問題が使っている小分類（削除済みの問題を含む）は、削除も別の大分類への移動もできない（400）

## 6. 決定事項

未決だった点のうち、次のことを決めた。

| 決めたこと | 内容 |
|---|---|
| 穴埋めの形式 | 選択肢が登録されている問題は選択式、ない問題は記入式。1問ごとに切り替わる（採点は5章の採点ルール） |
| 管理者が見られる成績 | 学習者ごとの一覧に加え、1人ずつの分野別正答率と解答履歴まで見られる |
| 試験日 | 学習期間は設けず、試験名と試験日を複数登録できる。画面には今日以降で一番近い試験日までの残り日数を出し、なければ何も出さない |
| 削除の方針 | ユーザと問題は論理削除（削除日時を入れて画面に出さない）にし、1年以内なら復元できる。1年たったら完全削除のスクリプト（`backend/scripts/purge_deleted.py`）で行を消す。それ以外は物理削除。行を消すときは、外部キーごとに子の行を一緒に消す（CASCADE）か参照を空にする（SET NULL）。削除済みのユーザ・問題は一覧・出題・集計から外す。問題の編集と復元では空欄を消して作り直さず、空欄IDを保ったまま更新する（作り直すと解答履歴・解説も消えるため）。詳しくは `docs/design/db.md` |
| 分類と小問 | 問題は大分類（分野）・小分類・形式（穴埋め・記述・誤りを正す）で分類し、分類が確かかどうかを確認状態で持つ。分類は1級と2級で共通。大分類が決まっていない問題は「未分類」として出題・集計する。小問のある問題でも、解答は大問の空欄をすべて答えてからまとめて表示する |
