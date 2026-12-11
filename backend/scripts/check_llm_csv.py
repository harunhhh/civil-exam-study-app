"""LLM で読み取った問題 CSV・答え CSV が見本（docs/import/llm-csv-guide.md）どおりかを確かめる。

backend/ で次のように実行する。

    python -m scripts.check_llm_csv フォルダ
    python -m scripts.check_llm_csv R5_2級_問題.csv R5_2級_答え.csv

フォルダを渡すと、中の「〇〇_問題.csv」と「〇〇_答え.csv」を名前で組にして確かめる。
DB には何も書かない。エラーが1つでもあれば終了コード 1 で終わる。
"""

import csv
import importlib.util
import re
import sys
from collections import defaultdict
from pathlib import Path

QUESTION_COLUMNS = [
    "grade",
    "year",
    "number",
    "sub_number",
    "category",
    "exam_section",
    "field",
    "subfield",
    "text",
    "word_bank",
    "figure",
    "image_file",
    "answer_sheet",
    "source",
    "note",
    "checked_by",
]
ANSWER_COLUMNS = [
    "grade",
    "year",
    "number",
    "sub_number",
    "label",
    "correct_answer",
    "alt_answers",
    "underlined",
    "answer_count",
    "key_points",
    "explanation",
    "source",
    "note",
]
# 答え CSV の最後に足してよい列。今までの CSV（この列なし）もそのまま読める
# F28: 更新時に付与される更新日時（updated_at / 更新日時）を許容する
OPTIONAL_ANSWER_COLUMNS = [
    "image_file",
    "alternative_image_file",
    "choices",
    "app_label",
    "question_format",
    "updated_at",
    "更新日時",
]
OPTIONAL_QUESTION_COLUMNS = ["question_format", "updated_at", "更新日時"]
FORMAT_CATEGORIES = {
    "experience": "経験記述",
    "short_answer": "短文記述",
    "fill_in": "穴埋め",
    "choice": "4択問題",
    "correction": "誤りを正す",
}
CATEGORIES = {"穴埋め", "誤りを正す", "短文記述", "経験記述", "4択問題", "四肢択一"}
# 空欄がある形式（答え CSV に空欄ごとの正答が要る）
BLANK_CATEGORIES = {"穴埋め", "誤りを正す"}
EXAM_SECTIONS = {"必須問題", "選択問題(1)", "選択問題(2)", "選択問題", "オリジナル問題"}


def _initial_classification() -> tuple[list[str], dict[str, set[str]]]:
    """大分類と小分類の一覧を、それを DB に入れるマイグレーションから読む（アプリと食い違わないように）。

    管理画面で後から足した小分類はここに入らないので、チェックでは「一覧にない」と出る。
    """
    versions = Path(__file__).resolve().parents[1] / "migrations" / "versions"
    path = next(versions.glob("*_add_classification_and_sub_questions.py"))
    spec = importlib.util.spec_from_file_location("initial_classification", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    subfields = {
        field: {name for _, names in themes for name in names}
        for field, themes in module.SUBFIELDS.items()
    }
    return list(module.FIELDS), subfields


FIELD_LIST, SUBFIELDS = _initial_classification()
FIELDS = set(FIELD_LIST)
LIST_SEPARATOR = "｜"
MARKER = re.compile(r"\{\{([^{}]*)\}\}")
# 穴埋めの問題の中にある記述の設問（平成の〔設問2〕など）の答えの記号。{{記述1}} のように本文に書く。
# 語群から選ばないので語群のチェックをせず、答える数・採点のポイントを書いてよい
WRITTEN_LABEL = re.compile(r"記述[0-9]+")


def is_written_label(label: str) -> bool:
    return bool(WRITTEN_LABEL.fullmatch(label))


# 図の画像は data/images に置き、image_file にはファイル名だけを書く
IMAGE_FILE = re.compile(r'[^\\/:*?"<>|]+\.(png|jpg|jpeg|gif|webp)', re.IGNORECASE)


class Report:
    def __init__(self):
        self.errors: list[str] = []
        self.warnings: list[str] = []

    def error(self, where: str, message: str):
        self.errors.append(f"{where}: {message}")

    def warn(self, where: str, message: str):
        self.warnings.append(f"{where}: {message}")


def check_image_files(where: str, value: str, report: Report) -> None:
    """image_file は「｜」で区切って何枚でも書ける。重なりや、ファイル名でないものはエラー。"""
    names = [name.strip() for name in value.split(LIST_SEPARATOR)]
    if any(not IMAGE_FILE.fullmatch(name) for name in names):
        report.error(
            where,
            "image_file には data/images に置いた画像のファイル名だけを書いてください。"
            "何枚もあるときは「｜」で区切る（例: R5_2級_問題9_図1.png｜R5_2級_問題9_図2.png。"
            "png・jpg・gif・webp）。",
        )
    if len(set(names)) != len(names):
        report.error(where, "image_file に同じファイル名が2回あります。")


def read_rows(
    path: Path, columns: list[str], report: Report, optional: list[str] | None = None
) -> list[tuple[int, dict]]:
    """CSV を読む。optional の列は、最後にあってもなくてもよい（ないときは空として読む）。"""
    optional = optional or []
    try:
        text = path.read_text(encoding="utf-8-sig")
    except UnicodeDecodeError:
        report.error(path.name, "UTF-8 で保存してください（Excel の場合は「CSV UTF-8」）。")
        return []
    reader = csv.DictReader(text.splitlines(keepends=True), strict=True)
    try:
        header = reader.fieldnames or []
        if (
            header[: len(columns)] != columns
            or any(key not in optional for key in header[len(columns) :])
            or len(header) != len(set(header))
        ):
            report.error(path.name, f"1行目の列名が見本と違います。見本: {','.join(columns)}")
            return []
        rows = []
        for raw in reader:
            line = reader.line_num
            if None in raw or any(value is None for value in raw.values()):
                report.error(
                    f"{path.name}:{line}", "列の数が見本と違います（引用符の閉じ忘れなど）。"
                )
                continue
            if not any(value.strip() for value in raw.values()):
                continue
            row = {key: value.strip() for key, value in raw.items()}
            for key in optional:
                row.setdefault(key, "")
            rows.append((line, row))
        return rows
    except csv.Error as error:
        report.error(path.name, f"CSV として読めません（{error}）。引用符を確認してください。")
        return []


def as_int(value: str, low: int, high: int) -> int | None:
    return int(value) if value.isdigit() and low <= int(value) <= high else None


def key_fields(where: str, row: dict, report: Report):
    grade = as_int(row["grade"], 1, 2)
    year = as_int(row["year"], 2008, 2100)
    number = as_int(row["number"], 1, 99)
    sub = as_int(row["sub_number"], 0, 50)
    for name, value, rule in [
        ("grade", grade, "1 か 2"),
        ("year", year, "西暦の年度（例: R5 は 2023）"),
        ("number", number, "大問の番号（1 以上）"),
        ("sub_number", sub, "0（前文）か小問の番号"),
    ]:
        if value is None:
            report.error(where, f"{name} は {rule} にしてください（今の値: {row[name]!r}）。")
    if None in (grade, year, number, sub):
        return None
    return grade, year, number, sub


def check_questions(path: Path, report: Report):
    """大問ごとに {小問の番号: (行, 記号の一覧)} などをまとめて返す。"""
    problems: dict[tuple, dict] = {}
    for line, row in read_rows(path, QUESTION_COLUMNS, report, OPTIONAL_QUESTION_COLUMNS):
        where = f"{path.name}:{line}"
        key = key_fields(where, row, report)
        if key is None:
            continue
        grade, year, number, sub = key
        problem = problems.setdefault(
            (grade, year, number),
            {
                "category": None,
                "subs": {},
                "word_bank": [],
                "first_line": line,
                "formats": {},
                "categories": {},
            },
        )
        if row["category"] not in CATEGORIES:
            report.error(
                where, f"category は {'・'.join(sorted(CATEGORIES))} のどれかにしてください。"
            )
        elif problem["category"] is None:
            problem["category"] = row["category"]
        problem["categories"][sub] = row["category"]
        if row.get("question_format"):
            if row["question_format"] not in FORMAT_CATEGORIES:
                report.error(where, "question_format の値が不正です。")
            problem["formats"][sub] = row["question_format"]
        # 必須/選択・大分類・小分類は大問ごとに決まるので、大問の全行で同じにする
        shared = (row["exam_section"], row["field"], row["subfield"])
        if problem.setdefault("shared", shared) != shared:
            report.error(where, "同じ大問の中で exam_section・field・subfield のどれかが違います。")
        if row["exam_section"] not in EXAM_SECTIONS:
            report.error(
                where,
                f"exam_section は {'・'.join(sorted(EXAM_SECTIONS))} のどれかにしてください。",
            )
        if row["field"] and row["field"] not in FIELDS:
            report.error(
                where,
                f"field は大分類8つのどれか、または空にしてください（今の値: {row['field']!r}）。",
            )
        elif row["subfield"]:
            if not row["field"]:
                report.error(
                    where, "subfield（小分類）を書くときは、field（大分類）も書いてください。"
                )
            elif row["subfield"] not in SUBFIELDS.get(row["field"], set()):
                report.error(
                    where,
                    f"subfield「{row['subfield']}」は大分類「{row['field']}」の小分類の一覧にありません"
                    "（docs/import/llm-prompt.md の一覧から選ぶ）。",
                )
        if not row["text"]:
            report.error(where, "text（本文）が空です。")
        if row["image_file"]:
            check_image_files(where, row["image_file"], report)
            if not row["figure"]:
                report.warn(where, "image_file があるのに figure（図の場所）が空です。")
        if "\n" in row["text"] or "\r" in row["text"]:
            report.warn(
                where, "本文に改行が入っています。PDF の行の折り返しは消して1行にしてください。"
            )
        if sub in problem["subs"]:
            report.error(where, f"小問 {sub} が2回出てきます。")
            continue
        labels = MARKER.findall(row["text"])
        for label in labels:
            if not label or len(label) > 10:
                report.error(where, f"空欄の記号 {{{{{label}}}}} は1〜10文字にしてください。")
        if row["text"].count("{{") != len(labels) or row["text"].count("}}") != len(labels):
            report.error(where, "{{ と }} の組が合っていません。")
        if sub == 0 and labels:
            report.error(
                where,
                "前文（sub_number 0）には {{ }} を使わず、「（イ）～（ホ）」のようにそのまま書いてください（画面で入力欄になるため）。",
            )
            labels = []
        problem["subs"][sub] = (line, labels)
        if row["word_bank"]:
            if sub != 0:
                report.error(where, "word_bank（語群）は sub_number 0 の行にだけ書いてください。")
            items = [item.strip() for item in row["word_bank"].split(LIST_SEPARATOR)]
            if any(not item for item in items) or len(set(items)) != len(items):
                report.error(
                    where, "word_bank は「｜」で区切り、空や重複がないようにしてください。"
                )
            problem["word_bank"] = items

    for (grade, year, number), problem in problems.items():
        where = f"{path.name}:{problem['first_line']}（{grade}級 {year} 問題{number}）"
        if 0 not in problem["subs"]:
            report.error(where, "sub_number 0（前文）の行がありません。")
        # 同じ記号が別の小問にも出てくることがある（R5 2級 問題6 など）。
        # 空欄はアプリでは1つの小問に属するので、最初に出てくる小問の空欄として扱う
        owner: dict[str, int] = {}
        for sub, (_, labels) in sorted(problem["subs"].items()):
            for label in labels:
                owner.setdefault(label, sub)
        problem["blanks"] = owner
        has_blanks = bool(owner)
        if len(set(problem["categories"].values())) > 1:
            for sub, category in problem["categories"].items():
                kind = next(
                    (kind for kind, name in FORMAT_CATEGORIES.items() if name == category), None
                )
                if kind:
                    problem["formats"].setdefault(sub, kind)
        if problem["formats"]:
            continue
        if problem["category"] in BLANK_CATEGORIES and not has_blanks:
            report.error(
                where,
                f"{problem['category']} なのに、小問の本文に {{{{イ}}}} の形の空欄がありません。",
            )
        if problem["category"] not in BLANK_CATEGORIES and has_blanks:
            report.warn(
                where,
                f"{problem['category']} なのに空欄 {{{{…}}}} があります。category を確認してください。",
            )
        if problem["word_bank"] and problem["category"] != "穴埋め":
            report.warn(where, "語群があるのは普通は穴埋めだけです。category を確認してください。")
    return problems


def check_answers(path: Path, problems: dict, report: Report):
    seen: dict[tuple, int] = {}
    answered: dict[tuple, set] = defaultdict(set)
    for line, row in read_rows(path, ANSWER_COLUMNS, report, OPTIONAL_ANSWER_COLUMNS):
        where = f"{path.name}:{line}"
        key = key_fields(where, row, report)
        if key is None:
            continue
        grade, year, number, sub = key
        problem = problems.get((grade, year, number))
        if problem is None:
            report.error(where, f"問題 CSV に {grade}級 {year} 問題{number} がありません。")
            continue
        if sub not in problem["subs"]:
            report.error(where, f"問題 CSV の問題{number}に小問 {sub} がありません。")
            continue
        label = row["label"]
        identity_label = label or row.get("app_label", "")
        if (grade, year, number, sub, identity_label) in seen:
            report.error(
                where,
                f"同じ答え（問題{number} 小問{sub} {label or '記述'}）が {seen[(grade, year, number, sub, identity_label)]} 行目にもあります。",
            )
            continue
        seen[(grade, year, number, sub, identity_label)] = line
        if row["image_file"]:
            check_image_files(where, row["image_file"], report)
        if row.get("question_format") and row["question_format"] not in FORMAT_CATEGORIES:
            report.error(where, "question_format の値が不正です。")
        if row.get("alternative_image_file"):
            check_image_files(where, row["alternative_image_file"], report)
        effective_category = FORMAT_CATEGORIES.get(
            row.get("question_format") or problem["formats"].get(sub), problem["category"]
        )
        alternatives = (
            [a.strip() for a in row["alt_answers"].split(LIST_SEPARATOR)]
            if row["alt_answers"]
            else []
        )
        if any(not a for a in alternatives):
            report.error(where, "alt_answers は「｜」で区切り、空の要素がないようにしてください。")
        if row["correct_answer"] in alternatives:
            report.warn(where, "alt_answers に正答と同じ語句が入っています。")
        category = effective_category
        if category in BLANK_CATEGORIES:
            if not label:
                report.error(where, f"{category} の答えには label（空欄の記号）を書いてください。")
                continue
            first = problem["blanks"].get(label)
            if first is None:
                report.error(where, f"空欄 {label} は問題{number}の本文にありません。")
                continue
            if first != sub:
                report.error(
                    where,
                    f"空欄 {label} は小問 {first} に最初に出てくるので、sub_number を {first} にしてください。",
                )
                continue
            answered[(grade, year, number)].add(label)
            bank = (
                row.get("choices", "").split(LIST_SEPARATOR)
                if row.get("choices")
                else problem["word_bank"]
            )
            if (
                bank
                and not is_written_label(label)
                and row["correct_answer"]
                and row["correct_answer"] not in bank
            ):
                report.error(
                    where,
                    f"正答「{row['correct_answer']}」が語群にありません（2級の選択式は語群から選ぶ）。語群か正答の読み取りを確認してください。",
                )
        elif category in ("4択問題", "四肢択一"):
            bank = (
                row.get("choices", "").split(LIST_SEPARATOR)
                if row.get("choices")
                else problem["word_bank"]
            )
            if bank and row["correct_answer"] and row["correct_answer"] not in bank:
                report.warn(
                    where,
                    f"正答「{row['correct_answer']}」が選択肢にありません。選択肢か正答の読み取りを確認してください。",
                )
            if label:
                answered[(grade, year, number)].add(label)
        elif label:
            report.error(where, f"{category} の答えでは label を空にしてください。")
        if category == "誤りを正す" and not row["underlined"]:
            report.error(where, "誤りを正す問題では、underlined に下線部の語句を書いてください。")
        if category != "誤りを正す" and row["underlined"]:
            report.error(where, "underlined（下線部の語句）は誤りを正す問題にだけ書いてください。")
        # 短文記述と、穴埋めの中の記述の設問（記号が 記述1 など）には、答える数と採点のポイントを書ける
        written = category in {"短文記述", "経験記述"} or (
            category in BLANK_CATEGORIES and is_written_label(label)
        )
        if row["answer_count"]:
            if not written:
                report.error(
                    where,
                    "answer_count（答える数）は短文記述と、記号が 記述1 などの記述の設問にだけ書いてください。",
                )
            elif as_int(row["answer_count"], 1, 20) is None:
                report.error(
                    where, "answer_count は 1〜20 の数にしてください（「2つ選び」なら 2）。"
                )
        if row["key_points"]:
            points = [p.strip() for p in row["key_points"].split(LIST_SEPARATOR)]
            if not written:
                report.error(
                    where,
                    "key_points（採点のポイント）は短文記述と、記号が 記述1 などの記述の設問にだけ書いてください。",
                )
            elif any(not p for p in points):
                report.error(
                    where, "key_points は「｜」で区切り、空の要素がないようにしてください。"
                )
        if category == "経験記述" and not row.get("app_label"):
            report.warn(
                where, "経験記述には決まった答えがありません。答え CSV に書かなくてよいです。"
            )

    for (grade, year, number), problem in problems.items():
        if problem["category"] not in BLANK_CATEGORIES and not problem["formats"]:
            continue
        missing = sorted(set(problem["blanks"]) - answered[(grade, year, number)])
        if missing:
            report.warn(
                f"{path.name}（{grade}級 {year} 問題{number}）",
                f"空欄 {'・'.join(missing)} の答えがありません（解答 PDF にないなら問題 CSV の note に書いてください）。",
            )


def pairs_in(folder: Path, report: Report) -> list[tuple[Path, Path]]:
    found = []
    for question in sorted(folder.glob("*_問題.csv")):
        answer = question.with_name(question.name.replace("_問題.csv", "_答え.csv"))
        if not answer.exists():
            report.error(question.name, f"組になる {answer.name} がありません。")
            continue
        found.append((question, answer))
    for answer in sorted(folder.glob("*_答え.csv")):
        if not answer.with_name(answer.name.replace("_答え.csv", "_問題.csv")).exists():
            report.error(answer.name, "組になる 〇〇_問題.csv がありません。")
    if not found and not report.errors:
        report.error(
            folder.name or str(folder), "「〇〇_問題.csv」と「〇〇_答え.csv」の組が見つかりません。"
        )
    return found


def check(paths: list[str]) -> Report:
    report = Report()
    if len(paths) == 1 and Path(paths[0]).is_dir():
        pairs = pairs_in(Path(paths[0]), report)
    elif len(paths) == 2:
        pairs = [(Path(paths[0]), Path(paths[1]))]
    else:
        report.error("引数", "フォルダを1つ、または 問題CSV と 答えCSV の2つを渡してください。")
        pairs = []
    for question, answer in pairs:
        problems = check_questions(question, report)
        check_answers(answer, problems, report)
    return report


def main(argv: list[str] | None = None) -> int:
    report = check(sys.argv[1:] if argv is None else argv)
    for line in report.errors:
        print(f"エラー  {line}")
    for line in report.warnings:
        print(f"確認    {line}")
    print(f"エラー {len(report.errors)} 件、確認 {len(report.warnings)} 件")
    return 1 if report.errors else 0


if __name__ == "__main__":
    sys.exit(main())
