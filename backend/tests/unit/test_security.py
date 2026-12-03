"""Unit tests for cryptographic security, password hashing, and JWT tokens."""

import uuid
from datetime import timedelta
from unittest.mock import patch

import pytest
from fastapi import HTTPException

from app.core.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_google_id_token,
    verify_password,
)


def test_password_hashing_and_verification() -> None:
    """Verify bcrypt salt hashing and constant-time password verification."""
    password = "SuperSecretPassword123!"
    hashed = hash_password(password)

    assert hashed != password
    assert hashed.startswith("$2b$")
    assert verify_password(password, hashed) is True
    assert verify_password("WrongPassword!", hashed) is False


def test_jwt_lifecycle_and_claims() -> None:
    """Verify JWT access token generation and claims decoding."""
    user_id = uuid.uuid4()
    claims = {"email": "alex@example.com", "role": "CANDIDATE"}
    token = create_access_token(subject=user_id, claims=claims)

    decoded = decode_access_token(token)
    assert decoded["sub"] == str(user_id)
    assert decoded["email"] == "alex@example.com"
    assert decoded["role"] == "CANDIDATE"
    assert "exp" in decoded


def test_jwt_expiration() -> None:
    """Verify expired JWT tokens raise HTTP 401 Unauthorized."""
    user_id = uuid.uuid4()
    token = create_access_token(
        subject=user_id,
        expires_delta=timedelta(seconds=-10),  # expired in past
    )

    with pytest.raises(HTTPException) as exc_info:
        decode_access_token(token)
    assert exc_info.value.status_code == 401
    assert "expired" in exc_info.value.detail.lower()


def test_invalid_jwt_token() -> None:
    """Verify malformed JWT tokens raise HTTP 401 Unauthorized."""
    with pytest.raises(HTTPException) as exc_info:
        decode_access_token("not.a.valid.jwt.token")
    assert exc_info.value.status_code == 401
    assert "invalid" in exc_info.value.detail.lower()


def test_verify_google_id_token_success() -> None:
    """Verify successful Google ID token verification returns claims."""
    mock_payload = {
        "sub": "google-user-12345",
        "email": "candidate@gmail.com",
        "email_verified": True,
        "name": "Jane Doe",
        "picture": "https://lh3.googleusercontent.com/photo.jpg",
        "iss": "https://accounts.google.com",
    }
    with patch("google.oauth2.id_token.verify_oauth2_token", return_value=mock_payload):
        claims = verify_google_id_token("mock-google-id-token", client_id="test-client-id")
        assert claims["sub"] == "google-user-12345"
        assert claims["email"] == "candidate@gmail.com"
        assert claims["email_verified"] is True
        assert claims["name"] == "Jane Doe"


def test_verify_google_id_token_unverified_email() -> None:
    """Verify token with email_verified=False is rejected with 401."""
    mock_payload = {
        "sub": "google-user-12345",
        "email": "unverified@gmail.com",
        "email_verified": False,
        "iss": "https://accounts.google.com",
    }
    with patch("google.oauth2.id_token.verify_oauth2_token", return_value=mock_payload):
        with pytest.raises(HTTPException) as exc_info:
            verify_google_id_token("mock-google-id-token")
        assert exc_info.value.status_code == 401
        assert "GOOGLE_EMAIL_NOT_VERIFIED" in exc_info.value.detail


def test_verify_google_id_token_invalid_issuer() -> None:
    """Verify token with forged/unrecognized issuer is rejected with 401."""
    mock_payload = {
        "sub": "google-user-12345",
        "email": "attacker@fake.com",
        "email_verified": True,
        "iss": "https://rogue-issuer.com",
    }
    with patch("google.oauth2.id_token.verify_oauth2_token", return_value=mock_payload):
        with pytest.raises(HTTPException) as exc_info:
            verify_google_id_token("mock-google-id-token")
        assert exc_info.value.status_code == 401
        assert "INVALID_TOKEN_ISSUER" in exc_info.value.detail


def test_verify_google_id_token_invalid_signature() -> None:
    """Verify ValueError from Google verification raises 401 INVALID_GOOGLE_TOKEN."""
    with patch(
        "google.oauth2.id_token.verify_oauth2_token",
        side_effect=ValueError("Token expired or invalid signature"),
    ):
        with pytest.raises(HTTPException) as exc_info:
            verify_google_id_token("corrupt-token")
        assert exc_info.value.status_code == 401
        assert "INVALID_GOOGLE_TOKEN" in exc_info.value.detail


def test_invalid_bypass_token_rejected() -> None:
    """Verify decode_access_token strictly rejects arbitrary tokens including legacy bypass strings."""
    from app.core.security import decode_access_token

    with pytest.raises(HTTPException) as exc_info:
        decode_access_token("dev-local-bypass-token")
    assert exc_info.value.status_code == 401
    assert "Invalid authentication token" in exc_info.value.detail


@pytest.mark.asyncio
async def test_dev_bypass_token_requires_local_dev_and_skip_auth(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify get_current_user rejects dev-local-bypass-token unless local dev AND SKIP_AUTH=true."""
    from unittest.mock import AsyncMock

    from fastapi.security import HTTPAuthorizationCredentials

    from app.core.config import Settings
    from app.core.security import get_current_user

    creds = HTTPAuthorizationCredentials(scheme="Bearer", credentials="dev-local-bypass-token")
    mock_db = AsyncMock()

    # Non-local environment (e.g. staging) with SKIP_AUTH=true must still reject bypass token
    monkeypatch.setenv("SKIP_AUTH", "true")
    monkeypatch.setattr(
        "app.core.security.settings",
        Settings(environment="staging", jwt_secret_key="x" * 32),
    )
    with pytest.raises(HTTPException) as exc_info:
        await get_current_user(credentials=creds, db=mock_db)
    assert exc_info.value.status_code == 401

    # Local dev without SKIP_AUTH=true must also reject bypass token
    monkeypatch.delenv("SKIP_AUTH", raising=False)
    monkeypatch.setattr(
        "app.core.security.settings",
        Settings(environment="development", jwt_secret_key="x" * 32),
    )
    with pytest.raises(HTTPException) as exc_info2:
        await get_current_user(credentials=creds, db=mock_db)
    assert exc_info2.value.status_code == 401
