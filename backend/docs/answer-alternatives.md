# 採点結果の文字の別解

`POST /api/answers` の `results` の各要素に `alt_answers: string[]` を追加しました。
通常の採点結果と、短文記述・誤りを正す問題の `reveal_only: true` の両方で返します。

```json
{
  "blank_id": 2,
  "is_correct": true,
  "correct_answer": "架空の正答",
  "alt_answers": ["架空の別解1", "架空の別解2"],
  "explanation": null,
  "images": []
}
```

別解は既存の `alt_answers` テーブルから登録順に取得します。未登録の場合は `[]` です。
別解による採点の基準や、履歴の保存方法は変わりません。
`submitted_only` や小問指定で対象にならない空欄の別解は結果に含めません。
出題APIには追加せず、回答前には公開しません。

画面側は採点結果または自己採点の解答例を表示する際、`alt_answers` が空でなければ
正答の下に「別解」として一覧表示してください。各文字列はHTMLにせずテキストとして
表示し、記述解答の改行も保持してください。
別解画像は引き続き `images` の `purpose: "alternative"` で区別します。

このPRの変更対象はバックエンドのみです。画面の対応はGit対象外の確認用コピーに用意しています。
