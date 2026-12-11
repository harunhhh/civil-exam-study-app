# 社内サーバーの本番設定チェック

`SHIKAKU_ENVIRONMENT=production` では、危険な設定のままAPIを起動しない。
debug=false・Secure Cookie=true・具体的なallowed_hosts・そのホストのHTTPS Originを必須にする。
ワイルドカード、localhost、ループバックIPv4、HTTP Origin、認証情報付きURL、パス付きURLを拒否する。
本番ではHostヘッダーを検証し、書き込みのOriginは設定済みのURLだけを許可する。
開発時だけ許可していたrequest.base_url由来のOriginを本番では自動追加しない。
本番の `/docs`・`/redoc`・`/openapi.json` は無効。開発モードの従来動作は維持する。

`.env.example` のホスト例を本番の社内ホストへ置き換える。
IPv6・別ホストのフロント配信は現段階でサポートしない。フロントとAPIを同じOriginで配信する前提。

これは設定の検証であって、TLS証明書・HTTPS終端・ネットワークACLを自動設定するものではない。
社内サーバーでHTTPSを用意し、ブラウザからログインした際にCookieへSecureが付くことを確認する。
APIはリバースプロキシ経由に限定し、Hostを元の社内ホストで転送する。
転送ヘッダーの信頼対象は実際のプロキシIPに限定し、`--forwarded-allow-ips=*` は使わない。
既存のフロント用CSPも別途配信サーバーで設定する。
developmentのまま本番に配置する誤りはこの仕組みでは判定できないため、配置時にenvironmentを確認する。

確認：`python -m pytest tests/test_production_settings.py -q`。
不安全な設定の起動拒否、Host拒否、HTTPS Origin許可、HTTP/別ポートOrigin拒否、仕様画面無効を検証する。
バックアップの頻度・6世代保存・DB定義・ログイン試行制限は変更しない。
