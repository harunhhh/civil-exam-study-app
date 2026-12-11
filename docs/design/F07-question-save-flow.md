# F07 問題保存処理の整理

save_questionに集まっていた処理を、役割ごとの内部関数へ分ける。

- _find_question_for_save：新規作成・編集・削除済み問題の復元の対象を取得。
- _plan_blank_updates：既存空欄と入力を対応付け、記号変更・削除と履歴/解説の保護を確認。
- _save_blank_answers：空欄IDを保ち、正答・選択肢・別解を更新。
- save_question：分野の確認、上記処理の呼び出し、問題本体の更新、最後のcommitをまとめる。

要件F07の登録・編集・論理削除・復元、入力検証、空欄IDと履歴の保持は変更しない。
F09からcommit_changes=Falseで使う場合のflushと、呼び出し元の全件commit/rollbackも維持する。
API・DB・エラー案内・画面操作は変更しない。保守担当が処理を追いやすくするための内部整理。

確認：python -m pytest tests/test_questions_api.py tests/test_question_edit_guidance.py -q。
