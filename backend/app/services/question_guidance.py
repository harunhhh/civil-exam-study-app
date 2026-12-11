"""問題入力の検証結果を、画面にそのまま表示できる案内にする。"""


def question_input_message(errors: list[dict]) -> str:
    names = {
        "grade": "級",
        "year": "年度",
        "number": "問題番号",
        "field_id": "分野",
        "text": "問題文",
        "images": "図",
        "image_path": "図の保存先",
        "blanks": "空欄一覧",
        "label": "空欄記号",
        "blank_id": "編集対象の空欄",
        "correct_answer": "正答",
        "choices": "選択肢",
        "alt_answers": "別解",
    }
    messages = []
    for error in errors:
        location = error["loc"]
        if error["type"] == "value_error":
            message = error["msg"].removeprefix("Value error, ")
        else:
            field = str(location[1]) if len(location) > 1 else ""
            label = names.get(field, "入力内容")
            if field == "blanks" and len(location) > 3 and isinstance(location[2], int):
                label = (
                    f"空欄一覧の{location[2] + 1}件目の{names.get(str(location[3]), '入力内容')}"
                )
            message = label + "の入力内容を確認してください。"
        if message not in messages:
            messages.append(message)
    return " ".join(messages)
