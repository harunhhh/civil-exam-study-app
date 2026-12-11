"""FastAPIアプリのエントリポイント。"""

from importlib import import_module
from pkgutil import iter_modules

from fastapi import FastAPI, Request
from fastapi.exception_handlers import http_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app import routers
from app.core.config import settings
from app.core.error_messages import DATABASE_UNAVAILABLE
from app.core.security_headers import SecurityHeadersMiddleware
from app.db.session import DatabaseConfigurationError
from app.services.mock_exam_guidance import mock_exam_input_message
from app.services.question_guidance import question_input_message


def create_app() -> FastAPI:
    """テストや今後のサービス追加のため、生成処理を関数として分離する。"""
    settings.validate_production()
    production = settings.environment == "production"
    application = FastAPI(
        title=settings.app_name,
        debug=settings.debug,
        docs_url=None if production else "/docs",
        redoc_url=None if production else "/redoc",
        openapi_url=None if production else "/openapi.json",
    )
    application.add_middleware(
        TrustedHostMiddleware, allowed_hosts=settings.allowed_hosts, www_redirect=False
    )
    application.add_middleware(SecurityHeadersMiddleware)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Content-Type", "X-CSRF-Token"],
    )
    # 機能別PRでmain.pyが競合しないよう、routers内の各モジュールのrouterを登録する。
    for module in sorted(iter_modules(routers.__path__), key=lambda item: item.name):
        application.include_router(import_module(f"app.routers.{module.name}").router)

    @application.exception_handler(DatabaseConfigurationError)
    async def handle_database_configuration(request: Request, exc: DatabaseConfigurationError):
        return JSONResponse(status_code=503, content={"detail": DATABASE_UNAVAILABLE})

    @application.exception_handler(OverflowError)
    async def handle_integer_overflow(request: Request, exc: OverflowError):
        # SQLite の整数（64ビット）を超える数（巨大な年度・ID・ページ番号など）は、
        # 入力の誤りとして 422 にする。それ以外の OverflowError は今までどおり 500。
        if "SQLite INTEGER" in str(exc):
            return JSONResponse(status_code=422, content={"detail": "数値が大きすぎます。"})
        return JSONResponse(status_code=500, content={"detail": "Internal Server Error"})

    @application.exception_handler(StarletteHTTPException)
    async def handle_http_error(request: Request, exc: StarletteHTTPException):
        if exc.status_code == 503 and exc.detail == (
            "DBを利用できません。接続とマイグレーションを確認してください。"
        ):
            return JSONResponse(
                status_code=503, content={"detail": DATABASE_UNAVAILABLE}, headers=exc.headers
            )
        return await http_exception_handler(request, exc)

    @application.exception_handler(RequestValidationError)
    async def handle_validation_error(request: Request, exc: RequestValidationError):
        # ログインの入力ミスでは、422レスポンスに入力パスワードを含めない。
        if request.url.path == "/api/auth/login":
            return JSONResponse(
                status_code=422, content={"detail": "ログインの入力形式が正しくありません。"}
            )
        # 管理APIのパスワード等も、入力値をエラーに含めない。
        question_path = request.url.path.removeprefix("/api/admin/questions")
        if (
            request.method in {"POST", "PUT"}
            and request.url.path.startswith("/api/admin/questions")
            and (
                not question_path or (question_path.startswith("/") and question_path[1:].isdigit())
            )
        ):
            return JSONResponse(
                status_code=422, content={"detail": question_input_message(exc.errors())}
            )
        if request.url.path.startswith("/api/admin/mock-exams"):
            return JSONResponse(
                status_code=422, content={"detail": mock_exam_input_message(exc.errors())}
            )
        errors = [{key: error[key] for key in ("loc", "msg", "type")} for error in exc.errors()]
        return JSONResponse(status_code=422, content={"detail": errors})

    return application


app = create_app()
