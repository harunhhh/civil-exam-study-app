"""模試の入力位置が分かる検証エラー。入力値は含めない。"""


def mock_exam_input_message(errors):
    labels = {
        "title": "試験名",
        "grade": "級",
        "exam_stage": "1次・2次の区分",
        "time_limit_minutes": "試験時間（1〜480分）",
        "reviewer_user_id": "採点を担当する管理者",
        "sub_question_number": "小問番号",
        "question_id": "選択した問題",
        "first_exam_question_id": "選択した一次問題",
        "experience_format_id": "経験記述フォーマット",
        "expected_updated_at": "編集開始時の情報",
    }
    messages = []
    for error in errors:
        location = error.get("loc", ())
        if error.get("type") == "value_error":
            message = error.get("msg", "").removeprefix("Value error, ")
        elif error.get("type") == "extra_forbidden":
            message = (
                "画面と保存先の情報が更新されています。入力を控えて画面を再読み込みしてください。"
            )
        else:
            prefix = ""
            if "sections" in location:
                i = location.index("sections")
                if len(location) > i + 1 and isinstance(location[i + 1], int):
                    prefix += f"第{location[i + 1] + 1}部の"
            if "items" in location:
                i = location.index("items")
                if len(location) > i + 1 and isinstance(location[i + 1], int):
                    prefix += f"問題{location[i + 1] + 1}の"
            label = labels.get(str(location[-1]) if location else "", "設定")
            message = (
                prefix
                + label
                + (
                    "を入力してください。"
                    if error.get("type") == "missing"
                    else "を確認してください。"
                )
            )
        if message not in messages:
            messages.append(message)
    return " ".join(messages) or "問題番号と試験時間の設定を確認してください。"
