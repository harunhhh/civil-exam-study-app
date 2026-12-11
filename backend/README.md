# 土木施工管理技士 学習アプリ — バックエンド

FastAPI / SQLAlchemy / SQLite。リポジトリのルートフォルダをVS Codeで開く。

本人による学習者の新規登録は `POST /api/auth/register`。
メールアドレスとパスワードを設定し、登録後はそのままログインできる。
詳細と画面担当への接続方法は [利用者の自己登録](docs/self-registration.md) を参照。

## 開発環境

確認済みの環境は Windows・Python 3.14（3.11 以上で動く）・pip/venv。セットアップの手順はリポジトリ直下の README の「動かし方」にある。

チームで環境を合わせる場合は、動作確認済みの **Windows / Python 3.14.5 / pip・venv** を使う。
`backend/.python-version` にPythonのバージョン、`requirements.lock.txt` に実行・開発用パッケージの
固定バージョンを記録している。Python自体は別途3.14.5をインストールする。
`.python-version` だけではWindowsの `py` や既存の仮想環境のバージョンは切り替わらない。
以下はリポジトリ直下のPowerShellで実行する。
既存の `backend/.venv` がPython 3.14.5なら、仮想環境の作成は省略する。
別バージョンの場合は、その環境を退避してから新しく作成する。

```powershell
py -3.14 --version  # Python 3.14.5 と表示されることを確認
py -3.14 -m venv backend/.venv
Set-Location backend
.\.venv\Scripts\python.exe -m pip install -r requirements.lock.txt -e ".[dev]"
.\.venv\Scripts\python.exe --version
.\.venv\Scripts\python.exe -m pip check
```

`pyproject.toml` と `requirements.txt` は対応するバージョン範囲、`requirements.lock.txt` は
今回確認したWindows環境の固定値。環境を合わせるときは上の `-r` を付ける。
OSが異なる環境は別途検証する。依存関係を更新したら固定値も更新してテストを実行する。
コードの差による不一致を避けるため、確認対象のGitコミットも全員で合わせる。
チームの `main` を基準に、`git rev-parse --short HEAD` で確認対象のコミットを共有する。
PRの動作を確認する場合は、そのPRのブランチとコミットを全員で合わせる。
過去の開発ブランチのコミットを、現在の全機能の確認対象として使わない。

VS CodeのPythonインタープリターは `backend/.venv/Scripts/python.exe` を選ぶ。
既に別のPythonを選択していた場合は、コマンドパレットの
「Python: インタープリターを選択」で切り替える。
テストはテストエクスプローラーから実行できる。F5は「FastAPI: 開発サーバー」を起動する。
「ターミナル → タスクの実行」からテスト・マイグレーション適用・DB接続確認も行える。

## SQLiteの初期化と確認

以下はすべて `backend/` で実行する。

```powershell
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m scripts.check_db
.\.venv\Scripts\python.exe -m scripts.check_db --schema
.\.venv\Scripts\python.exe -m alembic current
.\.venv\Scripts\python.exe -m alembic check
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m ruff check app scripts tests migrations
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

ファイルやテストを指定せずに `pytest -q` で全部流すと、自動でCPUの数だけ同時に走らせる（`pytest-xdist`）。
ファイルやテストを指定したときは1つずつ流す。全部を1つずつ流したいときは `-n 0` を付ける。
GitHub Actions は止めているので、PRを出す前に手元で全部流す。

```powershell
.\.venv\Scripts\python.exe -m pytest -q        # 全部（並列）
.\.venv\Scripts\python.exe -m pytest -q -n 0   # 全部（1つずつ）
.\.venv\Scripts\python.exe -m pytest tests/test_questions_api.py -q   # 指定したものだけ（1つずつ）
```

接続先はOS環境変数 `SHIKAKU_DATABASE_URL`、`backend/.env` の `SHIKAKU_DATABASE_URL`、
リポジトリ直下の `data/app.db` の順に決まる。`DATABASE_URL` も互換用の別名として受け付ける。
同じ設定元に両方ある場合は `SHIKAKU_DATABASE_URL` が優先される。APIとAlembicは同じ設定を使う。
別のDBに接続する場合は絶対パスを指定する。

```dotenv
SHIKAKU_DATABASE_URL=sqlite:///C:/Users/<user>/shikaku_app/data/app.db
```

`backend/.env.example` は設定の見本。`.env` と `data/` はGitに入れない。
設定変更後はサーバーを再起動する。テーブルの作成・変更はAlembicで行い、
API起動時には自動作成しない。外部キー制約は各接続で有効になる。
DB設計は [docs/design/db.md](../docs/design/db.md) を参照。
最新のAPI契約は `/docs` と `docs/design/Fxx-*.md`、チームの合意は
[開発ルール・API設計](../docs/dev-rules-api.md) を参照する。
[初期SQLite統合の記録](../docs/design/backend-integration.md) は当時の経緯と検証結果であり、
現在の未実装機能の一覧ではない。

起動確認: `http://127.0.0.1:8000/api/health`（`{"status":"ok"}`）。
DBを含む準備確認: `http://127.0.0.1:8000/api/ready`（`{"status":"ready"}`）。
準備確認はDBを変更せず、接続、必要なテーブル・列、Alembicの適用状態を確認する。
API仕様: `http://127.0.0.1:8000/docs`。

## デモ用のサンプルデータ

他の人のPCでデモを動かすときは、`backend/` で次を実行する。
DBを最新の形にしてから、ダミーのユーザー・分野・問題・解答履歴・試験日・修正報告を入れる。

```powershell
.\.venv\Scripts\python.exe -m scripts.seed_demo
```

- ログインはすべてパスワード `demo-pass-1234`（デモ専用。本番のDBでは使わない）
  - 管理者：`admin@example.com`
  - 学習者：`learner1@example.com`・`learner2@example.com`・`learner3@example.com`
  - 削除済み（ログインできない。復元の確認用）：`deleted@example.com`
- 問題はすべて自作のダミー（問題文は「（ダミー）」で始まる）。本物の過去問は入れない
- すでにユーザーか問題が入っているDBには入れない。やり直すときは `data/app.db` を消してから実行する

## 現在の実装範囲

以下は機能別の設計資料と初期実装PRの対応。PR番号は実装の経緯を確認するためのもの。
手元で使える実装は、取得したコミットのコードと `/docs` を基準に確認する。
後続PRで分類・小問、同時更新、保存競合への対応も追加されている。

| 機能 | PR |
|---|---|
| F01 認証DB連携・初回管理者登録 | #47 |
| F02 ユーザー管理・論理削除・復元 | #50 |
| F04・F05 実DB出題・選択肢シャッフル | #48 |
| F06・F10 採点・正答と解説・履歴保存 | #49 |
| F07 問題管理・IDを保った編集・復元 | #52 |
| F08 解説の追記履歴 | #53 |
| F11 進捗・管理者の成績と履歴 | #54 |
| F12 誤答復習 | #55 |
| F13 試験日 | #56 |
| F14 修正報告 | #57 |
| F17 分野管理 | #51 |
| F03・F17 大分類・小分類・小問のDB追加 | #81 |

PDFの形式別抽出・精度改善と原本照合は変換担当との連携事項。
F15（短文のAI採点）は、Ollama と qwen3.5:4b で試作したが、社内サーバーのスペック（GPU なし）の問題でやめ、コードを消した。
F16は任意の拡張。テスト件数やAPI本数は追加実装で変わるため、取得したコミットで確認する。

## バックエンドの配置

構成図・処理フローは [バックエンド設計](../docs/design/backend-architecture.md) を参照する。

| 場所 | 役割 |
|---|---|
| `app/main.py` | APIの入口、共通ミドルウェア、ルーター登録 |
| `app/routers/` | URL、認証・権限、APIの入出力 |
| `app/schemas/` | 入出力の型と検証 |
| `app/services/` | 出題・採点・管理機能などの処理 |
| `app/core/` | 共通設定、パスワード、Cookie、Origin等 |
| `app/db/`・`app/models/` | DB接続・取得処理・テーブル定義 |
| `migrations/` | DBの変更履歴。過去のファイルも必要 |
| `scripts/` | 管理者作成、確認、バックアップ、デモ等の手動・定期処理 |
| `tests/` | 機能・権限・データ保護・同時更新の検証 |

ルーターは起動時に自動登録するため、通常のimport検索で参照がないように見えても必要。
`__init__.py` はパッケージ定義やモデル登録に使う。空ファイルという理由だけでは削除しない。

## チームのGitHubとの接続

開発中はチームの非公開リポジトリで管理した。
最新の `main` から機能ごとの作業ブランチを作り、PRでレビューを受ける。
SQLite接続の改善と静的チェックの整理は、この開発環境設定とは別のPRで扱う。
この手順書の接続設定・検証結果は、それらを合わせた状態を前提にしている。
