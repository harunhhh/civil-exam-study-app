"""サーバーの起動確認とDBを含む準備確認用のAPI。"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.error_messages import DATABASE_UNAVAILABLE
from app.db.readiness import schema_ready
from app.db.session import get_db
from app.schemas.health import HealthResponse, ReadinessResponse

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health", response_model=HealthResponse, summary="API起動確認")
def health() -> HealthResponse:
    """プロセスがリクエストを処理できるかを確認する。"""
    return HealthResponse(status="ok")


@router.get("/ready", response_model=ReadinessResponse, summary="API・DB準備確認")
def ready(db: Session = Depends(get_db)) -> ReadinessResponse:
    """DB接続、必要な表・列、マイグレーション適用状態を読み取りだけで確認する。"""
    connection = db.connection()
    if not schema_ready(connection):
        raise HTTPException(status_code=503, detail=DATABASE_UNAVAILABLE)
    return ReadinessResponse(status="ready")
