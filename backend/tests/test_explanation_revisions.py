"""解説の更新は元の版を残して追加する。DBスキーマは未確定のためRepositoryはテスト用。"""

from datetime import UTC, datetime

import pytest

from app.services.explanations import ExplanationRevision, append_explanation_revision


class InMemoryExplanationRepository:
    def __init__(self) -> None:
        self.revisions: list[ExplanationRevision] = []

    def add_revision(self, *, question_id, blank_id, body, created_by) -> ExplanationRevision:
        revision = ExplanationRevision(
            id=len(self.revisions) + 1,
            question_id=question_id,
            blank_id=blank_id,
            body=body,
            created_by=created_by,
            created_at=datetime.now(UTC),
        )
        self.revisions.append(revision)
        return revision


def test_editing_explanation_appends_without_overwriting_old_revision() -> None:
    repo = InMemoryExplanationRepository()
    first = append_explanation_revision(
        repo, question_id=1, blank_id=5, body="最初の説明", created_by=9
    )
    second = append_explanation_revision(
        repo, question_id=1, blank_id=5, body="改訂した説明", created_by=9
    )
    assert first.id != second.id
    assert [r.body for r in repo.revisions] == ["最初の説明", "改訂した説明"]
    assert repo.revisions[0] == first


def test_blank_id_can_be_none_and_whitespace_is_trimmed() -> None:
    repo = InMemoryExplanationRepository()
    result = append_explanation_revision(
        repo, question_id=1, blank_id=None, body=" 説明です ", created_by=2
    )
    assert result.blank_id is None
    assert result.body == "説明です"


@pytest.mark.parametrize(
    "values",
    [
        {"question_id": 0, "blank_id": None, "body": "本文", "created_by": 1},
        {"question_id": 1, "blank_id": 0, "body": "本文", "created_by": 1},
        {"question_id": 1, "blank_id": None, "body": " ", "created_by": 1},
        {"question_id": 1, "blank_id": None, "body": "本文", "created_by": 0},
    ],
)
def test_invalid_revision_is_not_saved(values) -> None:
    repo = InMemoryExplanationRepository()
    with pytest.raises(ValueError):
        append_explanation_revision(repo, **values)
    assert not repo.revisions
