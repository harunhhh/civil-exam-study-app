# F26 お知らせ：API・担当Cへの受け渡し

PR215のF26・Q4/Q5に対応。DBは担当Aの#227のモデルを使用する。モデル・マイグレーション・接続設定は変更しない。

## API

認証は既存のセッション。管理APIは管理者限定。更新系は既存のOrigin確認を使う。

| API                                   | 内容                                                                                                      |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| GET /api/admin/announcements?page=1   | 管理者用一覧。20件／頁、期限切れを含む。チェック・既読者情報は返さない                                    |
| POST /api/admin/announcements         | 作成。title（1〜200字）、content（1〜5000字）、target_audience（learners／all）、question_ids、expires_at |
| DELETE /api/admin/announcements/{id}  | 削除。画面で確認後に操作。成功204                                                                         |
| GET /api/announcements?page=1         | 本人の対象・期限内だけ。本人のcheckedを返す。20件／頁                                                     |
| PUT /api/announcements/{id}/check     | 学習者本人のチェック。入力はcheckedのみ。他人のIDは指定できない                                           |
| POST /api/announcements/{id}/practice | リンクの問題を通常演習として開始。同じ級の再開対象を置き換える                                            |
| GET /api/announcements/{id}/practice  | 本人の保存済みリンク学習を再開。作成・更新しない                                                          |
| POST /api/announcements/{id}/complete | session_idで本人の完了状態を確認して自動チェック                                                          |

一覧はitems・has_more。表示データはannouncement_id・title・content・target_audience・question_ids・created_at・expires_at。本人向けだけcheckedを追加する。
本文はテキストとして描画し、HTMLやスクリプトとして挿入しない。

表示期限はタイムゾーン付き日時、未来のみ。省略・nullは期限なし。期限切れ・対象外・存在しないお知らせは本人用では404。
リンクは既存の保存・再開機能に合わせ、同じ級の穴埋め・短文記述を20大問まで。重複・削除済み・別級の混在を拒否する。選択順を保持する。読めない／解答できない問題は開始時にも拒否する。

## 自動チェック

- クライアントが「完了した」と送るだけでは付けない。
- サーバー上の本人の学習セッションが完了し、対象の大問集合がリンクと一致することを確認する。
- 全空欄の回答数を満たし、お知らせ作成後の完了であることを確認する。スキップ・別人・別問題・古い完了では付けない。
- チェック更新は重複要求でも1行。チェック失敗を解答保存失敗と混同せず、チェックだけ再試行できる。
- 元のお知らせから「保存したリンク学習を再開する」で再開する。通常ホームの再開は既存クライアントなので、お知らせの自動チェックの経路を使うには元のリンクへ戻る。

## 画面・担当の境界

- A09：`/admin/announcements`。管理者メニューの入口を追加済み。
- リンク学習：`/notice-practice?notice={announcement_id}`。開始・再開の選択後に既存S04を使用する。学び方を変えた後は元のお知らせへ自動チェックを誤送信しない。
- `MascotNotice.tsx`：マスコットと吹き出し、本人のチェック、問題リンク、ページ切り替え、再試行。実画像の内容確認はしていない。
- ホームへの配置は担当C。`key={currentUser.id}`、`canCheck={currentUser.role === 'learner'}`、`onPractice={(id) => go('/notice-practice?notice=' + id)}`を渡す。ホーム本体はこのPRで変更していない。
- 個人宛メッセージ・管理者向け既読一覧は作らない。

## 検証・残り

バックエンドの入力・権限・完了判定は架空のオブジェクトとセッションの代役で検証。実DB・SQLiteファイルを作成せず、親conftestを読み込まない `pytest --confcutdir=tests/isolated tests/isolated/test_announcements_contract.py` を使う。
フロントの新規試験はチェック成功／失敗、未完了、再学習、別の学び方、一覧の宛先を確認する。既存フロントの回帰試験も実施する。

実DBとの結合・Cのホーム配置・実ブラウザ・企業PC・同時書き込みは未確認。アプリ起動やDB適用の完了とは扱わない。
