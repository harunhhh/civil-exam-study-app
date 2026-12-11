"""STEP 3-Aのパスワード処理・入力スキーマの単体テスト（DB不要）。"""

import pytest
from pydantic import ValidationError

from app.core.passwords import hash_password, password_needs_rehash, verify_password
from app.schemas.auth import CurrentUser, LoginRequest


def test_hash_is_argon2id_and_not_plaintext() -> None:
    password = "sample-Password!123"
    password_hash = hash_password(password)
    assert password_hash.startswith("$argon2id$")
    assert password not in password_hash
    assert verify_password(password, password_hash)


def test_salted_hash_changes_each_time() -> None:
    password = "same-sample-password"
    assert hash_password(password) != hash_password(password)


def test_wrong_password_is_rejected() -> None:
    password_hash = hash_password("correct-sample")
    assert not verify_password("wrong-sample", password_hash)
    assert not verify_password("", password_hash)


def test_invalid_hash_is_rejected_without_exception() -> None:
    assert not verify_password("sample", "not-a-password-hash")
    assert password_needs_rehash("not-a-password-hash")


def test_current_hash_does_not_need_rehash() -> None:
    password_hash = hash_password("sample-for-rehash")
    assert not password_needs_rehash(password_hash)


def test_login_request_accepts_company_email_format() -> None:
    data = LoginRequest(email="staff@example.co.jp", password="sample-pass")
    assert data.email == "staff@example.co.jp"
    assert data.password == "sample-pass"


def test_login_request_rejects_bad_email_and_empty_password() -> None:
    with pytest.raises(ValidationError):
        LoginRequest(email="not-an-email", password="sample-pass")
    with pytest.raises(ValidationError):
        LoginRequest(email="staff@example.co.jp", password="")


def test_current_user_has_no_secret_fields() -> None:
    user = CurrentUser(id=1, email="staff@example.co.jp", role="learner", name="表示名")
    assert user.model_dump() == {
        "id": 1,
        "email": "staff@example.co.jp",
        "role": "learner",
        "name": "表示名",
    }


def test_invalid_role_is_rejected() -> None:
    with pytest.raises(ValidationError):
        CurrentUser(id=1, email="staff@example.co.jp", role="superuser")
