# XSSを防ぐ表示方式と配信ヘッダー

## 方式

APIは利用者の文章をHTMLへ埋め込まずJSONとして返し、画面はReactの通常の文字列表示を使う。
現在のfrontend/srcに `dangerouslySetInnerHTML` / `innerHTML` / `document.write` の使用は見つからない。
JSON内の `<script>` 等を一律に削除する方式は採用しない。表示場所に応じたエスケープが必要であり、
JSONを返すだけでは将来の画面の危険なHTML挿入を防げない。

## このPRの追加

- APIのJSON・画像に `Content-Security-Policy: default-src 'none'; base-uri 'none'; frame-ancestors 'none'`。
- HTTPレスポンスに `X-Content-Type-Options: nosniff`。ブラウザによるContent-Typeの推測を抑える。
- `X-Frame-Options: DENY`。埋め込みによるクリックジャッキングを防ぐ補助。
- `Referrer-Policy: same-origin`。外部サイトへ参照元を送らない。
- Reactの静的HTML配信用に、外部・インラインスクリプトを許可しないNginxのCSP設定例を追加。

Swagger/RedocのHTMLは外部スクリプトを必要とするため、API用CSPの対象外。
**バックエンドのヘッダーだけでは別サーバーから配信されるフロントのHTMLは保護されない。**
フロント配信のNginxのlocationにも同じ考え方のセキュリティヘッダーを設定し、
本番サーバーで `nginx -t` と画面操作を確認する。Nginx設定例はこのPCで動作検証していない。
現在のstyle属性を維持するためstyle-srcのunsafe-inlineは残すが、script-srcには付けない。
本番は同一Originでフロントと `/api` を配信する前提。Vite開発サーバーにはこの本番CSPを適用しない。

## 確認と限界

`python -m pytest tests/test_security_headers.py -q`。
スクリプト風入力がJSONデータのまま返ること、保護ヘッダー、認証・検証エラー、API仕様画面を確認。
これはブラウザ上で攻撃が実行されないことを検証するE2Eテストではない。
新たにHTML・Markdown表示や外部URLを導入する際は、サニタイズ・URLスキーム許可リストを個別に設計する。
問題図としてSVG/HTMLを許可しない。Content-Typeと公開範囲の確認も継続する。

参考：[OWASP XSS Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html)。
