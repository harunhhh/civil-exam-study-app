"""LLM で読み取った CSV のチェック（scripts/check_llm_csv.py）を検証する。すべて架空データ。"""

from pathlib import Path

from scripts.check_llm_csv import ANSWER_COLUMNS, QUESTION_COLUMNS, check

SAMPLES = Path(__file__).resolve().parents[2] / "docs" / "import" / "samples"


def write(path: Path, columns: list[str], rows: list[dict]) -> Path:
    lines = [",".join(f'"{c}"' for c in columns)]
    for row in rows:
        lines.append(",".join(f'"{row.get(c, "")}"' for c in columns))
    path.write_text("\n".join(lines) + "\n", encoding="utf-8-sig")
    return path


def question(sub, text, **extra):
    base = {
        "grade": "2",
        "year": "2023",
        "number": "2",
        "sub_number": str(sub),
        "category": "穴埋め",
        "exam_section": "必須問題",
        "field": "土工",
        "text": text,
    }
    return {**base, **extra}


def answer(sub, label, correct, **extra):
    base = {
        "grade": "2",
        "year": "2023",
        "number": "2",
        "sub_number": str(sub),
        "label": label,
        "correct_answer": correct,
    }
    return {**base, **extra}


def run(tmp_path, questions, answers):
    q = write(tmp_path / "R5_2級_問題.csv", QUESTION_COLUMNS, questions)
    a = write(tmp_path / "R5_2級_答え.csv", ANSWER_COLUMNS, answers)
    return check([str(q), str(a)])


GOOD_QUESTIONS = [
    question(
        0, "（ダミー）次の（イ）・（ロ）に当てはまる語句を選びなさい。", word_bank="あ｜い｜う"
    ),
    question(1, "（ダミー）{{イ}}を行う。"),
    question(2, "（ダミー）{{ロ}}を確かめる。"),
]
GOOD_ANSWERS = [answer(1, "イ", "あ"), answer(2, "ロ", "い")]


def test_samples_pass():
    report = check([str(SAMPLES)])
    assert report.errors == []
    assert report.warnings == []


def test_good_pair_passes(tmp_path):
    report = run(tmp_path, GOOD_QUESTIONS, GOOD_ANSWERS)
    assert report.errors == []


def test_answer_not_in_word_bank_is_error(tmp_path):
    report = run(tmp_path, GOOD_QUESTIONS, [answer(1, "イ", "え"), answer(2, "ロ", "い")])
    assert any("語群にありません" in e for e in report.errors)


def test_answer_label_must_be_in_that_sub_question(tmp_path):
    report = run(tmp_path, GOOD_QUESTIONS, [answer(1, "ハ", "あ"), answer(2, "ロ", "い")])
    assert any("本文にありません" in e for e in report.errors)


def test_missing_answer_is_reported(tmp_path):
    report = run(tmp_path, GOOD_QUESTIONS, [answer(1, "イ", "あ")])
    assert report.errors == []
    assert any("空欄 ロ の答えがありません" in w for w in report.warnings)


def test_markers_in_lead_text_are_error(tmp_path):
    rows = [
        question(0, "（ダミー）次の{{イ}}に当てはまる語句。"),
        question(1, "（ダミー）{{イ}}を行う。"),
    ]
    report = run(tmp_path, rows, [answer(1, "イ", "あ")])
    assert any("前文" in e for e in report.errors)


def test_fill_in_without_blanks_is_error(tmp_path):
    rows = [question(0, "（ダミー）前文。"), question(1, "（ダミー）空欄が化けて E になった。")]
    report = run(tmp_path, rows, [])
    assert any("空欄がありません" in e for e in report.errors)


def test_unknown_values_and_lead_row_are_checked(tmp_path):
    rows = [question(1, "（ダミー）{{イ}}。", category="穴うめ", field="土木", grade="3")]
    report = run(tmp_path, rows, [])
    messages = " ".join(report.errors)
    assert "grade" in messages
    rows = [question(1, "（ダミー）{{イ}}。", category="穴うめ", field="土木")]
    messages = " ".join(run(tmp_path, rows, []).errors)
    assert "category" in messages
    assert "field" in messages
    assert "sub_number 0（前文）の行がありません" in messages


def test_subfield_must_belong_to_field(tmp_path):
    rows = [
        question(0, "（ダミー）前文。", subfield="盛土"),
        question(1, "（ダミー）{{イ}}。", subfield="盛土"),
    ]
    assert run(tmp_path, rows, [answer(1, "イ", "あ")]).errors == []
    rows = [
        question(0, "（ダミー）前文。", subfield="養生"),
        question(1, "（ダミー）{{イ}}。", subfield="養生"),
    ]
    report = run(tmp_path, rows, [answer(1, "イ", "あ")])
    assert any("小分類の一覧にありません" in e for e in report.errors)
    rows = [question(0, "（ダミー）前文。", field="", subfield="盛土")]
    assert any("field（大分類）も" in e for e in run(tmp_path, rows, []).errors)


def test_problem_level_values_must_match_in_all_rows(tmp_path):
    rows = [question(0, "（ダミー）前文。"), question(1, "（ダミー）{{イ}}。", field="安全管理")]
    report = run(tmp_path, rows, [answer(1, "イ", "あ")])
    assert any("exam_section・field・subfield" in e for e in report.errors)


def test_same_label_in_two_sub_questions_uses_the_first(tmp_path):
    # R5 2級 問題6 のように、同じ記号が別の小問にも出てくることがある
    rows = [
        question(0, "（ダミー）前文。"),
        question(1, "（ダミー）{{イ}}。"),
        question(2, "（ダミー）{{イ}}と{{ロ}}。"),
    ]
    good = [answer(1, "イ", "あ"), answer(2, "ロ", "い")]
    assert run(tmp_path, rows, good).errors == []
    report = run(tmp_path, rows, [answer(2, "イ", "あ"), answer(2, "ロ", "い")])
    assert any("小問 1 に最初に出てくる" in e for e in report.errors)


def test_short_answer_needs_no_label(tmp_path):
    rows = [
        question(0, "（ダミー）記述しなさい。", category="短文記述"),
        question(1, "（ダミー）留意点を2つ記述しなさい。", category="短文記述"),
    ]
    assert run(tmp_path, rows, [answer(1, "", "（ダミー）解答例")]).errors == []
    report = run(tmp_path, rows, [answer(1, "イ", "（ダミー）解答例")])
    assert any("label を空" in e for e in report.errors)


def test_broken_quotes_and_encoding_are_reported(tmp_path):
    q = tmp_path / "R5_2級_問題.csv"
    q.write_text(
        ",".join(f'"{c}"' for c in QUESTION_COLUMNS) + '\n"2","2023","2,"0"\n', encoding="utf-8"
    )
    a = write(tmp_path / "R5_2級_答え.csv", ANSWER_COLUMNS, [])
    assert check([str(q), str(a)]).errors
    q.write_bytes(",".join(QUESTION_COLUMNS).encode() + "\n本文".encode("cp932"))
    assert any("UTF-8" in e for e in check([str(q), str(a)]).errors)


def test_correction_needs_underlined_text(tmp_path):
    rows = [
        question(0, "（ダミー）下線部を直しなさい。", category="誤りを正す", word_bank=""),
        question(1, "（ダミー）高さ{{イ}}2m以上。", category="誤りを正す"),
    ]
    assert run(tmp_path, rows, [answer(1, "イ", "2m", underlined="2m")]).errors == []
    report = run(tmp_path, rows, [answer(1, "イ", "2m")])
    assert any("underlined" in e for e in report.errors)
    report = run(
        tmp_path, GOOD_QUESTIONS, [answer(1, "イ", "あ", underlined="x"), answer(2, "ロ", "い")]
    )
    assert any("誤りを正す問題にだけ" in e for e in report.errors)


def test_short_answer_count_and_key_points(tmp_path):
    rows = [
        question(0, "（ダミー）2つ記述しなさい。", category="短文記述"),
        question(1, "（ダミー）留意点。", category="短文記述"),
    ]
    good = answer(1, "", "（ダミー）解答例", answer_count="2", key_points="要点1｜要点2")
    assert run(tmp_path, rows, [good]).errors == []
    bad = answer(1, "", "（ダミー）解答例", answer_count="二", key_points="要点1｜")
    messages = " ".join(run(tmp_path, rows, [bad]).errors)
    assert "answer_count は 1〜20" in messages
    assert "key_points は「｜」" in messages
    report = run(
        tmp_path, GOOD_QUESTIONS, [answer(1, "イ", "あ", answer_count="1"), answer(2, "ロ", "い")]
    )
    assert any("記号が 記述1 などの記述の設問にだけ" in e for e in report.errors)


def test_written_label_inside_fill_in(tmp_path):
    """平成の〔設問2〕のように、穴埋めの問題の中にある記述の設問。記号は 記述1 など。"""
    rows = [
        question(
            0, "（ダミー）〔設問1〕の（イ）に当てはまる語句を選びなさい。", word_bank="あ｜い"
        ),
        question(1, "（ダミー）盛土の{{イ}}。"),
        question(2, "（ダミー）〔設問2〕留意点を2つ記述しなさい。{{記述1}}"),
    ]
    answers = [
        answer(1, "イ", "あ"),
        # 語群にない文でも、答える数・採点のポイントを書いてもエラーにしない
        answer(2, "記述1", "（ダミー）解答例", answer_count="2", key_points="要点1｜要点2"),
    ]
    assert run(tmp_path, rows, answers).errors == []
    # 記述の記号でない空欄は、今までどおり語群から選ぶ
    wrong = [answer(1, "イ", "語群にない"), answers[1]]
    assert any("語群にありません" in e for e in run(tmp_path, rows, wrong).errors)


def test_image_file_is_a_plain_image_name(tmp_path):
    rows = [
        question(0, "（ダミー）前文。", figure="p.3 図-1", image_file="R5_2級_問題2_図1.png"),
        question(1, "（ダミー）{{イ}}。", figure="", image_file=""),
    ]
    assert run(tmp_path, rows, [answer(1, "イ", "あ")]).errors == []
    rows[0]["image_file"] = "../images/図1.bmp"
    assert any("image_file" in e for e in run(tmp_path, rows, [answer(1, "イ", "あ")]).errors)


def test_several_image_files_and_answer_image_column(tmp_path):
    """図は「｜」区切りで何枚でも。答え CSV の最後に image_file の列を足してもよい。"""
    rows = [
        question(0, "（ダミー）前文。", figure="p.3 図-1・表-1", image_file="q_1.png｜q_2.png"),
        question(1, "（ダミー）{{イ}}。"),
    ]
    q = write(tmp_path / "R5_2級_問題.csv", QUESTION_COLUMNS, rows)
    a = write(
        tmp_path / "R5_2級_答え.csv",
        ANSWER_COLUMNS + ["image_file"],
        [answer(1, "イ", "あ", image_file="a_1.png｜a_2.png")],
    )
    assert check([str(q), str(a)]).errors == []
    # 同じファイルを2回書いたらエラー
    write(
        tmp_path / "R5_2級_答え.csv",
        ANSWER_COLUMNS + ["image_file"],
        [answer(1, "イ", "あ", image_file="a_1.png｜a_1.png")],
    )
    assert any("同じファイル名" in e for e in check([str(q), str(a)]).errors)
