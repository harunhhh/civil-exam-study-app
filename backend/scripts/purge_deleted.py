"""論理削除から1年たったユーザ・問題と、期限切れのログイン状態を完全に削除する。

年に1回、定期実行する想定（Windows のタスクスケジューラ。設定は docs/design/db.md）。
完全に削除すると元に戻せないので、削除の直前に必ずバックアップを取る。
バックアップに失敗したら削除しない。backend/ で次のように実行する。

    python -m scripts.purge_deleted            # バックアップを取ってから削除する
    python -m scripts.purge_deleted --dry-run  # 件数を表示するだけで削除しない

完全に削除すると、外部キーの設定（CASCADE / SET NULL）どおりに関連する行も消える。
例：問題を消すと、その空欄・選択肢・別解・解説・解答履歴・修正報告・問題と解答の図の行も消える。
図の画像ファイルは、ほかの問題が同じファイルを使っていなければ消す。

模擬試験からの参照は RESTRICT なので、そのまま消すと全体が失敗する。次のように扱う。
- 消すユーザの模擬試験の受験記録と、その採点結果は、ユーザより先に消す（画面の完全削除と同じ）。
- 模擬試験の出題設定に入っている問題は消さずに残し、件数を表示する。
  模擬試験の出題から外せば、次の実行で消える。
"""

import argparse
import sys
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import case, delete, func, select, union
from sqlalchemy.engine import Engine

from app.core.image_paths import resolve_image_file
from app.db.database_url import DATA_DIR
from app.db.session import get_engine
from app.models import (
    Blank,
    BlankImage,
    FirstExamQuestion,
    FirstExamQuestionImage,
    LoginSession,
    MockExamAttempt,
    MockExamItem,
    MockQuestionFeedback,
    Question,
    QuestionImage,
    QuestionRevision,
    User,
)
from app.models.first_exam import FirstExamChoiceImage, FirstExamExplanationImage
from app.services.image_files import snapshot_image_paths
from scripts import backup_db

# 論理削除してから完全に削除するまでの期間。この間は復元できる
RETENTION = timedelta(days=365)


@dataclass
class PurgeResult:
    users: int
    questions: int
    expired_sessions: int
    image_files: int
    first_exam_questions: int = 0
    # ユーザと一緒に消す、模擬試験の受験記録
    mock_exam_attempts: int = 0
    # 模擬試験の出題設定に入っているため、消さずに残した問題（2次・1次）
    kept_questions: int = 0
    kept_first_exam_questions: int = 0


def purge(engine: Engine, now: datetime, *, dry_run: bool = False) -> PurgeResult:
    """now を基準に、完全に削除する対象を数え、dry_run でなければ削除する。"""
    cutoff = now - RETENTION
    user_cond = User.deleted_at < cutoff
    old_question = Question.deleted_at < cutoff
    old_first_question = FirstExamQuestion.deleted_at < cutoff
    # 模擬試験の出題設定からの参照は RESTRICT。使われている問題は消さずに残す
    question_in_mock = Question.question_id.in_(
        select(MockExamItem.question_id).where(MockExamItem.question_id.is_not(None))
    )
    first_question_in_mock = FirstExamQuestion.id.in_(
        select(MockExamItem.first_exam_question_id).where(
            MockExamItem.first_exam_question_id.is_not(None)
        )
    )
    question_cond = old_question & ~question_in_mock
    first_question_cond = old_first_question & ~first_question_in_mock
    # ユーザからの参照が RESTRICT の受験記録は、ユーザより先に消す
    attempt_cond = MockExamAttempt.user_id.in_(select(User.user_id).where(user_cond))
    # 一次の旧データはファイル名だけの保存もある。画像APIと同じパスで参照を照合する。
    first_image = case(
        (FirstExamQuestion.image_file.like("images/%"), FirstExamQuestion.image_file),
        else_="images/" + FirstExamQuestion.image_file,
    )
    additional_image = case(
        (FirstExamQuestionImage.image_path.like("images/%"), FirstExamQuestionImage.image_path),
        else_="images/" + FirstExamQuestionImage.image_path,
    )
    session_cond = LoginSession.expires_at < now

    with engine.begin() as conn:
        purged = select(Question.question_id).where(question_cond)
        # 消す問題の、問題の図と解答の図のファイル
        image_paths = set(
            conn.scalars(
                union(
                    select(QuestionImage.image_path).where(QuestionImage.question_id.in_(purged)),
                    select(BlankImage.image_path)
                    .join(Blank, BlankImage.blank_id == Blank.blank_id)
                    .where(Blank.question_id.in_(purged)),
                )
            )
        )
        image_paths.update(
            conn.scalars(
                select(first_image).where(
                    first_question_cond, FirstExamQuestion.image_file.is_not(None)
                )
            )
        )
        image_paths.update(
            conn.scalars(
                select(additional_image)
                .join(FirstExamQuestion, FirstExamQuestionImage.question_id == FirstExamQuestion.id)
                .where(first_question_cond)
            )
        )
        for snapshot in conn.scalars(
            select(QuestionRevision.snapshot).where(QuestionRevision.question_id.in_(purged))
        ):
            image_paths.update(snapshot_image_paths(snapshot))
        image_paths.update(
            conn.scalars(
                select(FirstExamChoiceImage.image_path)
                .join(FirstExamQuestion, FirstExamChoiceImage.question_id == FirstExamQuestion.id)
                .where(first_question_cond)
            )
        )
        image_paths.update(
            conn.scalars(
                select(FirstExamExplanationImage.image_path)
                .join(
                    FirstExamQuestion, FirstExamExplanationImage.question_id == FirstExamQuestion.id
                )
                .where(first_question_cond)
            )
        )
        result = PurgeResult(
            users=conn.scalar(select(func.count()).where(user_cond)),
            questions=conn.scalar(select(func.count()).where(question_cond)),
            expired_sessions=conn.scalar(select(func.count()).where(session_cond)),
            image_files=0,
            first_exam_questions=conn.scalar(select(func.count()).where(first_question_cond)),
            mock_exam_attempts=conn.scalar(select(func.count()).where(attempt_cond)),
            kept_questions=conn.scalar(select(func.count()).where(old_question, question_in_mock)),
            kept_first_exam_questions=conn.scalar(
                select(func.count()).where(old_first_question, first_question_in_mock)
            ),
        )
        if dry_run:
            result.image_files = len(image_paths)
            return result

        conn.execute(delete(Question).where(question_cond))
        conn.execute(delete(FirstExamQuestion).where(first_question_cond))
        conn.execute(
            delete(MockQuestionFeedback).where(
                MockQuestionFeedback.attempt_id.in_(
                    select(MockExamAttempt.attempt_id).where(attempt_cond)
                )
            )
        )
        conn.execute(delete(MockExamAttempt).where(attempt_cond))
        conn.execute(delete(User).where(user_cond))
        conn.execute(delete(LoginSession).where(session_cond))
        # 残っている問題が同じファイルを使っていれば、そのファイルは消さない
        still_used = set(
            conn.scalars(
                union(
                    select(QuestionImage.image_path).where(
                        QuestionImage.image_path.in_(image_paths)
                    ),
                    select(BlankImage.image_path).where(BlankImage.image_path.in_(image_paths)),
                    select(first_image).where(first_image.in_(image_paths)),
                    select(additional_image).where(additional_image.in_(image_paths)),
                    select(FirstExamChoiceImage.image_path).where(
                        FirstExamChoiceImage.image_path.in_(image_paths)
                    ),
                    select(FirstExamExplanationImage.image_path).where(
                        FirstExamExplanationImage.image_path.in_(image_paths)
                    ),
                )
            )
        )
        for snapshot in conn.scalars(select(QuestionRevision.snapshot)):
            still_used.update(snapshot_image_paths(snapshot))
        image_paths -= still_used

    # 画像ファイルは DB の CASCADE では消えないので、DB の削除が確定してから消す
    for image_path in sorted(image_paths):
        if _remove_image(image_path):
            result.image_files += 1
    return result


def _remove_image(image_path: str) -> bool:
    """許可した画像だけを消す。DBやバックアップ・リンク先は削除しない。"""
    try:
        target = resolve_image_file(DATA_DIR, image_path)
    except (ValueError, OSError, RuntimeError):
        return False
    target.unlink()
    return True


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dry-run", action="store_true", help="件数を表示するだけで削除しない")
    args = parser.parse_args(argv)

    if not args.dry_run and backup_db.run(force=True) != 0:
        print("バックアップに失敗したので、完全削除は行いません。", file=sys.stderr)
        return 1
    result = purge(get_engine(), datetime.now(UTC), dry_run=args.dry_run)
    label = "削除対象（--dry-run のため削除していません）" if args.dry_run else "完全に削除しました"
    print(
        f"{label}: ユーザ {result.users}件、2次問題 {result.questions}件、"
        f"1次問題 {result.first_exam_questions}件、"
        f"模擬試験の受験記録 {result.mock_exam_attempts}件、"
        f"期限切れのログイン状態 {result.expired_sessions}件、画像ファイル {result.image_files}件"
    )
    if result.kept_questions or result.kept_first_exam_questions:
        print(
            f"模擬試験の出題設定に入っているため残した問題: 2次問題 {result.kept_questions}件、"
            f"1次問題 {result.kept_first_exam_questions}件"
            "（模擬試験の出題から外すと、次の実行で削除されます）"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
