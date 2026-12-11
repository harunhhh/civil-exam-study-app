# バックエンド構成・処理フロー

2026-10-14。main `9b3fa6f` の実装を基準とする。画面の設計・DBの列定義は各担当の資料を参照。
API契約は実行中の開発用 `/docs`、合意事項は [開発ルール](../dev-rules-api.md)。

## 構成

```mermaid
flowchart LR
    Browser[利用者のブラウザ] --> Proxy[本番のHTTPSリバースプロキシ]
    Proxy --> Entry[FastAPI main.py]
    Entry --> Middleware[Host・Origin・Cookie・権限確認]
    Middleware --> Router[routers: URLと入出力]
    Router --> Schema[schemas: 入力検証]
    Schema --> Service[services: 機能処理]
    Service --> Repository[db: 取得処理・接続]
    Service --> Model[models: テーブル操作]
    Repository --> SQLite[(SQLite / WAL)]
    Model --> SQLite
    Service --> Images[data/images の画像ファイル]
```

本番の配信構成は予定図。URL・証明書・自動起動・管理者権限は企業側と確定する。
開発では直接Uvicornへ接続できる。

| 場所 | 担当する処理 |
|---|---|
| app/main.py | アプリ生成、ルーター自動登録、共通ミドルウェアと入力エラー応答 |
| app/routers | URL、HTTPステータス、依存関係、機能の呼出し |
| app/schemas | 入出力の型・長さ・重複・許可値の検証 |
| app/core | 設定、パスワード、セッショントークン、Origin、画像パス、ヘッダー |
| app/services | 認証、出題、採点、管理、集計、取り込み |
| app/db | 接続設定、セッション、外部キー、WAL、取得用Repository |
| app/models | SQLAlchemyテーブル定義。詳細は [DB設計](db.md) |
| migrations | Alembicの変更履歴。API起動ではテーブルを自動作成しない |
| scripts | 管理者作成、接続確認、バックアップ、完全削除、デモ等 |
| tests | 正常系、入力不備、権限、保存競合、DB整合性等 |

## 認証

```mermaid
sequenceDiagram
    participant C as ブラウザ
    participant A as API
    participant D as SQLite
    C->>A: POST /api/auth/login
    A->>A: 入力・Origin確認
    A->>D: メールでユーザ取得
    A->>A: Argon2idでパスワード照合
    A->>D: ランダムトークンのSHA-256と期限を保存
    A-->>C: HttpOnly Cookieと利用者情報
    C->>A: Cookie付きAPI要求
    A->>D: トークンのダイジェスト・期限・利用者を確認
    A->>A: 管理操作ならadmin権限確認
    A-->>C: 本人または権限内のデータ
```

Cookieの期限は既定8時間。ログイン画面で「ログイン状態を保持する」を選ぶと30日（`remember_session_ttl_seconds`）で、使っても延ばさない。SameSite=Lax、パス=/api。
Secureは開発HTTPでfalse、本番ではtrue必須。DBに生のパスワード・生トークンを保存しない。
本人履歴・進捗・復習の利用者IDはCookieの認証結果から決める。
ログアウトは該当セッションを削除しCookieを消す。
削除・パスワード変更等での失効は [認証設計](F01-auth-database.md) と実装を参照。

## 出題・採点・履歴

```mermaid
flowchart TD
    Filter[GET filters: 条件一覧] --> Quiz[POST quiz-sessions]
    Quiz --> Find[級・年度・分類・形式で検索]
    Find --> Wrong{誤答復習か}
    Wrong -->|はい| Personal[本人の過去の誤答に絞る]
    Wrong -->|いいえ| Random[問題抽出・選択肢シャッフル]
    Personal --> Random
    Random --> Public[正答・別解を含めず返却]
    Public --> Answer[POST answers]
    Answer --> Check[問題・小問・空欄の所属を検証]
    Check --> Grade[空欄ごとに正誤判定]
    Grade --> History[本人の解答履歴を同一トランザクションで保存]
    History --> Result[正誤・正答・最新版の解説を返却]
    History --> Progress[本人履歴・進捗APIで集計]
```

選択式は登録された選択肢の文字列で判定。記入式はNFKCと空白除去を正答・別解に適用して比較。
これは短文の意味判定ではない。未回答も履歴へ記録する。
通常は大問の空欄をまとめて採点し、小問番号を指定したときはその小問だけを採点・保存する。
履歴がある空欄を編集で消して履歴を失う操作は拒否する。

## 管理・同時更新

ユーザ・問題の削除は論理削除。1年以内の復元、期間経過後の完全削除は既存DB仕様に従う。
ユーザ・問題・試験日はversionを持ち、編集時点のversionが古い場合は409。
versionを省略する既存クライアントには比較が適用されないため、画面との連携が必要。
SQLiteはWALと15秒の接続待ちを使用するが、書き込みは同時に1つずつ。
WAL・versionの追加だけで、本番の性能や全ての競合が保証されるわけではない。

画像取得APIはあるが、画像アップロード・差し替えAPIはまだ実装されていない。

## 保留・未検証

通常APIの模擬負荷・利用者分離・エラー案内の検証は、mainへ取り込み済みのPR #94〜#96と各資料を参照。
