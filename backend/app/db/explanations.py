from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.models import Explanation
from app.services.explanations import ExplanationRevision


class DatabaseExplanationRepository:
    def __init__(self, db: Session):
        self.db = db

    def add_revision(self, *, question_id: int, blank_id: int, body: str, created_by: int):
        now = datetime.now(UTC)
        record = Explanation(blank_id=blank_id, body=body, updated_by=created_by, updated_at=now)
        self.db.add(record)
        self.db.flush()
        return ExplanationRevision(
            record.explanation_id, question_id, blank_id, body, created_by, now
        )
