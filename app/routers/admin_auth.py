"""FastAPI dependency and helpers for signed, shared-password admin sessions."""
import base64
import binascii
import hashlib
import hmac
import logging
import secrets
import time

from fastapi import Depends, HTTPException, Request
from sqlalchemy.exc import ProgrammingError
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.models.entities import AdminCredential
from app.services.rate_limit import too_many_requests

logger = logging.getLogger(__name__)
COOKIE = "evsu_admin"
MAX_FAILS = 5
WINDOW_SECONDS = 300
MAX_RECOVERY_REQUESTS = 3
RECOVERY_WINDOW_SECONDS = 900
_PBKDF2_ITERATIONS = 600_000
_fails: dict[str, list[float]] = {}
_recovery_attempts: dict[str, list[float]] = {}


def _key(settings: Settings) -> bytes:
    return (settings.admin_secret or f"derived:{settings.admin_password}").encode()


def make_token(
    settings: Settings, now: float | None = None, auth_version: int = 0
) -> str:
    issued_at = time.time() if now is None else now
    expires = int(issued_at + settings.admin_session_hours * 3600)
    payload = f"{expires}.{auth_version}"
    signature = hmac.new(_key(settings), payload.encode(), hashlib.sha256).hexdigest()
    return f"{payload}.{signature}"


def token_valid(
    settings: Settings,
    token: str | None,
    now: float | None = None,
    auth_version: int = 0,
) -> bool:
    if not token:
        return False
    parts = token.split(".")
    if len(parts) != 3:
        return False
    expires, version, signature = parts
    if not expires.isdigit() or not version.isdigit():
        return False
    payload = f"{expires}.{version}"
    expected = hmac.new(_key(settings), payload.encode(), hashlib.sha256).hexdigest()
    current_time = time.time() if now is None else now
    return (
        hmac.compare_digest(signature, expected)
        and version == str(auth_version)
        and int(expires) > current_time
    )


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode(), salt, _PBKDF2_ITERATIONS, dklen=32
    )
    salt_text = base64.urlsafe_b64encode(salt).decode().rstrip("=")
    digest_text = base64.urlsafe_b64encode(digest).decode().rstrip("=")
    return f"pbkdf2_sha256${_PBKDF2_ITERATIONS}${salt_text}${digest_text}"


def verify_password_hash(password: str, encoded: str) -> bool:
    try:
        algorithm, iteration_text, salt_text, digest_text = encoded.split("$")
        iterations = int(iteration_text)
        if algorithm != "pbkdf2_sha256" or not 100_000 <= iterations <= 1_000_000:
            return False
        salt = base64.urlsafe_b64decode(salt_text + "=" * (-len(salt_text) % 4))
        expected = base64.urlsafe_b64decode(digest_text + "=" * (-len(digest_text) % 4))
    except (ValueError, binascii.Error):
        return False
    if len(salt) != 16 or len(expected) != 32:
        return False
    actual = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, iterations, dklen=len(expected))
    return hmac.compare_digest(actual, expected)


def password_ok(
    settings: Settings, given: str, stored_hash: str | None = None
) -> bool:
    if stored_hash is not None:
        return verify_password_hash(given, stored_hash)
    return bool(settings.admin_password) and hmac.compare_digest(
        given.encode(), settings.admin_password.encode()
    )


def reset_code_hash(settings: Settings, code: str) -> str:
    return hmac.new(
        settings.admin_secret.encode(),
        f"admin-password-reset:{code}".encode(),
        hashlib.sha256,
    ).hexdigest()


def too_many_fails(ip: str) -> bool:
    recent = [
        timestamp
        for timestamp in _fails.get(ip, [])
        if time.time() - timestamp < WINDOW_SECONDS
    ]
    _fails[ip] = recent
    return len(recent) >= MAX_FAILS


def record_fail(ip: str) -> None:
    _fails.setdefault(ip, []).append(time.time())


def clear_fails(ip: str) -> None:
    _fails.pop(ip, None)


def too_many_recovery_requests(ip: str) -> bool:
    return too_many_requests(
        _recovery_attempts, ip, MAX_RECOVERY_REQUESTS, RECOVERY_WINDOW_SECONDS
    )


def load_credential(db: Session) -> AdminCredential | None:
    try:
        return db.get(AdminCredential, 1)
    except ProgrammingError as exc:  # MySQL's error for a missing table
        logger.error("Could not read admin_credentials: %s", exc.orig)
        # 500, not 503: the sign-in page shows 503 as "switched off".
        raise HTTPException(
            500,
            {
                "message": "The database needs an update before you can sign in. Ask the "
                "developer to run database/add_admin_password_recovery.sql.",
                "field": None,
            },
        ) from exc


def require_admin(
    request: Request,
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> None:
    credential = load_credential(db)
    if not settings.admin_password and credential is None:
        raise HTTPException(503, "Admin page is switched off. Set ADMIN_PASSWORD in .env.")
    if credential is not None and not settings.admin_secret:
        raise HTTPException(503, "Set ADMIN_SECRET in .env to sign admin sessions.")
    auth_version = credential.auth_version if credential else 0
    if not token_valid(
        settings, request.cookies.get(COOKIE), auth_version=auth_version
    ):
        raise HTTPException(401, "Please sign in.")
