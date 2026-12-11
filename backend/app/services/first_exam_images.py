"""一次問題の画像一覧。旧1枚形式を読み、表示順・互換性を維持する。"""

from fastapi import HTTPException

from app.core.image_paths import validate_image_path
from app.models.first_exam import (
    FirstExamChoiceImage,
    FirstExamExplanationImage,
    FirstExamQuestionImage,
)


def image_files(row):
    if row is None:
        return []
    return list(getattr(row, "image_files", None) or ([row.image_file] if row.image_file else []))


def normalize_path(path):
    return validate_image_path(path if path.startswith("images/") else f"images/{path}")


def image_paths(row):
    return image_paths_from_values(image_files(row))


def image_paths_from_values(values):
    paths = []
    for path in values:
        try:
            paths.append(normalize_path(path))
        except ValueError:
            continue
    return list(dict.fromkeys(paths))


def requested_images(payload, row=None):
    current = image_files(row)
    if payload.image_files is not None:
        try:
            paths = [normalize_path(value) for value in payload.image_files]
        except (ValueError, AttributeError):
            raise HTTPException(
                422, "画像はdata/images配下の相対パスで指定してください。"
            ) from None
        if len(set(paths)) != len(paths) or any(len(path) > 255 for path in paths):
            raise HTTPException(422, "画像パスが重複しているか、255文字を超えています。")
        return paths
    if row is not None and "image_file" not in payload.model_fields_set:
        return current
    # 旧APIは先頭の画像だけ更新する。2枚目以降を黙って削除しない。
    return list(dict.fromkeys(([payload.image_file] if payload.image_file else []) + current[1:]))


def replace_images(db, row, paths, *, update_legacy=True):
    row.image_rows.clear()
    db.flush()  # 同じパス・順序の古い行を先に外す。全体は同じトランザクション。
    row.image_rows.extend(
        FirstExamQuestionImage(image_path=path, display_order=index)
        for index, path in enumerate(paths)
    )
    if update_legacy:
        row.image_file = paths[0] if paths else None


def choice_image_paths(row):
    if row is None:
        return {}
    return {
        int(number): image_paths_from_values(paths)
        for number, paths in (getattr(row, "choice_images", None) or {}).items()
    }


def all_image_paths(row):
    return list(
        dict.fromkeys(
            [
                *image_paths(row),
                *explanation_image_paths(row),
                *(path for paths in choice_image_paths(row).values() for path in paths),
            ]
        )
    )


def requested_choice_images(payload, row=None):
    if payload.choice_images is None:
        return choice_image_paths(row)
    result = {}
    for number, values in payload.choice_images.items():
        try:
            paths = [normalize_path(value) for value in values]
        except (ValueError, AttributeError):
            raise HTTPException(
                422, "選択肢の画像はdata/images配下の相対パスで指定してください。"
            ) from None
        if len(set(paths)) != len(paths) or any(len(path) > 255 for path in paths):
            raise HTTPException(422, "選択肢の画像パスが重複しているか、255文字を超えています。")
        result[number] = paths
    return result


def replace_choice_images(db, row, images):
    row.choice_image_rows.clear()
    db.flush()
    row.choice_image_rows.extend(
        FirstExamChoiceImage(choice_number=number, image_path=path, display_order=index)
        for number, paths in images.items()
        for index, path in enumerate(paths)
    )


def explanation_image_paths(row):
    return image_paths_from_values(getattr(row, "explanation_images", None) or [])


def requested_explanation_images(payload, row=None):
    if payload.explanation_images is None:
        return explanation_image_paths(row)
    try:
        paths = [normalize_path(value) for value in payload.explanation_images]
    except (ValueError, AttributeError):
        raise HTTPException(
            422, "解説画像はdata/images配下の相対パスで指定してください。"
        ) from None
    if len(set(paths)) != len(paths) or any(len(path) > 255 for path in paths):
        raise HTTPException(422, "解説の画像パスが重複しているか、255文字を超えています。")
    return paths


def replace_explanation_images(db, row, paths):
    row.explanation_image_rows.clear()
    db.flush()
    row.explanation_image_rows.extend(
        FirstExamExplanationImage(image_path=path, display_order=index)
        for index, path in enumerate(paths)
    )
