import pytest
from fastapi import Depends
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import Settings, settings
from app.core.request_origin import require_trusted_origin
from app.main import create_app

PRODUCTION = {
    "environment": "production",
    "debug": False,
    "session_cookie_secure": True,
    "allowed_hosts": ["learn.internal.example"],
    "cors_origins": ["https://learn.internal.example"],
}


@pytest.mark.parametrize(
    "change",
    [
        {"debug": True},
        {"session_cookie_secure": False},
        {"allowed_hosts": ["*"]},
        {"allowed_hosts": []},
        {"allowed_hosts": ["localhost"]},
        {"allowed_hosts": ["127.0.0.1"]},
        {"allowed_hosts": ["learn.internal.example:8000"]},
        {"cors_origins": []},
        {"cors_origins": ["http://learn.internal.example"]},
        {"cors_origins": ["https://other.internal.example"]},
        {"cors_origins": ["https://learn.internal.example/path"]},
        {"cors_origins": ["https://user@learn.internal.example"]},
    ],
)
def test_unsafe_production_configuration_fails(change):
    with pytest.raises(ValidationError):
        Settings(_env_file=None, **(PRODUCTION | change))


def test_development_keeps_http_configuration():
    config = Settings(
        _env_file=None,
        environment="development",
        session_cookie_secure=False,
        allowed_hosts=["*"],
        cors_origins=["http://localhost:5173"],
    )
    assert config.validate_production() is config


def test_production_host_and_origin_checks_and_hidden_docs(monkeypatch):
    config = Settings(_env_file=None, **PRODUCTION)
    for name in PRODUCTION:
        monkeypatch.setattr(settings, name, getattr(config, name))
    app = create_app()

    @app.post("/api/test-only-write", dependencies=[Depends(require_trusted_origin)])
    def write():
        return {"ok": True}

    with TestClient(app, base_url="https://learn.internal.example") as client:
        assert client.get("/api/health").status_code == 200
        assert client.get("/api/health", headers={"Host": "attacker.example"}).status_code == 400
        for path in ("/docs", "/redoc", "/openapi.json"):
            assert client.get(path).status_code == 404
        assert (
            client.post(
                "/api/test-only-write", headers={"Origin": "https://learn.internal.example"}
            ).status_code
            == 200
        )
        assert (
            client.post(
                "/api/test-only-write", headers={"Origin": "http://learn.internal.example"}
            ).status_code
            == 403
        )
        assert (
            client.post(
                "/api/test-only-write", headers={"Origin": "https://learn.internal.example:8000"}
            ).status_code
            == 403
        )


def test_mutated_unsafe_settings_are_rejected_at_app_creation(monkeypatch):
    monkeypatch.setattr(settings, "environment", "production")
    monkeypatch.setattr(settings, "session_cookie_secure", False)
    with pytest.raises(ValueError):
        create_app()
