"""メール欄に最初から入れるドメインは、画面に直書きせず設定（.env）から配る。"""

from app.core.config import settings


def test_email_domain_returns_first_allowed_domain_without_login(database_api, monkeypatch):
    client, _ = database_api
    monkeypatch.setattr(settings, "registration_allowed_domains", ["corp.internal", "sub.internal"])
    response = client.get("/api/auth/email-domain")
    assert response.status_code == 200
    assert response.json() == {"suffix": "@corp.internal"}


def test_email_domain_is_null_when_not_configured_or_sample_only(database_api, monkeypatch):
    client, _ = database_api
    monkeypatch.setattr(settings, "registration_allowed_domains", [])
    assert client.get("/api/auth/email-domain").json() == {"suffix": None}
    monkeypatch.setattr(settings, "registration_allowed_domains", ["example.co.jp", "example.com"])
    assert client.get("/api/auth/email-domain").json() == {"suffix": None}


def test_email_domain_falls_back_to_existing_user_domain_when_unconfigured(
    database_api, monkeypatch
):
    from sqlalchemy.orm import Session

    from app.models import User

    client, engine = database_api
    with Session(engine) as db:
        admin = db.get(User, 1)
        admin.login_id = "admin@corp.internal"
        db.commit()
    monkeypatch.setattr(settings, "registration_allowed_domains", [])
    assert client.get("/api/auth/email-domain").json() == {"suffix": "@corp.internal"}
    monkeypatch.setattr(settings, "registration_allowed_domains", ["example.co.jp", "example.com"])
    assert client.get("/api/auth/email-domain").json() == {"suffix": "@corp.internal"}


def test_email_domain_ignores_free_email_domains_and_prefers_corporate_domain(
    database_api, monkeypatch
):
    from sqlalchemy.orm import Session

    from app.models import User

    client, engine = database_api
    with Session(engine) as db:
        admin = db.get(User, 1)
        admin.login_id = "admin@gmail.com"
        learner = db.get(User, 2)
        learner.login_id = "yamada@corp.internal"
        db.commit()
    monkeypatch.setattr(settings, "registration_allowed_domains", [])
    assert client.get("/api/auth/email-domain").json() == {"suffix": "@corp.internal"}
    monkeypatch.setattr(settings, "registration_allowed_domains", ["gmail.com"])
    assert client.get("/api/auth/email-domain").json() == {"suffix": "@corp.internal"}
    with Session(engine) as db:
        learner = db.get(User, 2)
        learner.login_id = "learner@gmail.com"
        db.commit()
    monkeypatch.setattr(settings, "registration_allowed_domains", [])
    assert client.get("/api/auth/email-domain").json() == {"suffix": None}
