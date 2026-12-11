"""使われなくなった画像ファイルの片付け。

ファイルを消すのは DB の変更が確定（commit）してからにする。途中で失敗して DB が戻ったのに
ファイルだけ消えた、ということを防ぐため。消す前に、どの行からも使われていないことを確かめる。
"""

from sqlalchemy import case, select, union
from sqlalchemy.orm import Session

from app.core.image_paths import resolve_image_file
from app.db import database_url
from app.models import (
    BlankImage,
    FirstExamQuestion,
    FirstExamQuestionImage,
    QuestionImage,
    QuestionRevision,
)
from app.models.first_exam import FirstExamChoiceImage, FirstExamExplanationImage

# DB の変更が確定したら確かめる画像の場所を、セッションにためておく鍵
STALE_KEY = "stale_image_paths"


def mark_stale(db: Session, paths) -> None:
    """これから使われなくなるかもしれない画像の場所を覚えておく（消すのは commit のあと）。"""
    db.info.setdefault(STALE_KEY, set()).update(p for p in paths if p)


def forget_stale(db: Session) -> None:
    """DB を戻した（rollback・dry-run）ときは、ためた場所を捨てる。"""
    db.info.pop(STALE_KEY, None)


def snapshot_image_paths(snapshot: dict) -> set[str]:
    return {image["image_path"] for image in snapshot.get("images", [])} | {
        image["image_path"]
        for blank in snapshot.get("blanks", [])
        for image in blank.get("images", [])
    }


def remove_unused_files(db: Session) -> int:
    """commit のあとに呼ぶ。ためた場所のうち、どの行からも使われていないファイルを消す。"""
    paths = db.info.pop(STALE_KEY, set())
    if not paths:
        return 0
    primary_image = case(
        (FirstExamQuestionImage.image_path.like("images/%"), FirstExamQuestionImage.image_path),
        else_="images/" + FirstExamQuestionImage.image_path,
    )
    used = set(
        db.scalars(
            union(
                select(QuestionImage.image_path).where(QuestionImage.image_path.in_(paths)),
                select(BlankImage.image_path).where(BlankImage.image_path.in_(paths)),
                select(FirstExamQuestion.image_file).where(FirstExamQuestion.image_file.in_(paths)),
                select(primary_image).where(primary_image.in_(paths)),
                select(FirstExamExplanationImage.image_path).where(
                    FirstExamExplanationImage.image_path.in_(paths)
                ),
                select(FirstExamChoiceImage.image_path).where(
                    FirstExamChoiceImage.image_path.in_(paths)
                ),
            )
        )
    )
    for snapshot in db.scalars(select(QuestionRevision.snapshot)):
        used.update(snapshot_image_paths(snapshot) & paths)
    removed = 0
    for path in sorted(paths - used):
        try:
            resolve_image_file(database_url.DATA_DIR, path).unlink()
            removed += 1
        except (ValueError, OSError):
            # data/images の外・リンク・見つからないファイルは消さない
            continue
    return removed
