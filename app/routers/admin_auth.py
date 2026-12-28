"""FastAPI dependencies and helpers for signed admin sessions.

Two kinds of sign-in: the built-in main admin ("admin", password from .env or admin_credentials),
which nobody can turn off from the admin page, and one admin_accounts row per person.
"""
import base64
import binascii
import hashlib
import hmac
import logging
import re
import secrets
import time
from dataclasses import dataclass

from fastapi import Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.exc import ProgrammingError
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.models.entities import AdminAccount, AdminCredential, AdminRecoveryEmail
from app.services.rate_limit import too_many_requests

logger = logging.getLogger(__name__)
COOKIE = "evsu_admin"
BUILT_IN_USERNAME = "admin"
MAX_FAILS = 5
WINDOW_SECONDS = 300
MAX_RECOVERY_REQUESTS = 3
RECOVERY_WINDOW_SECONDS = 900
_PBKDF2_ITERATIONS = 600_000
# Checked for unknown usernames, so the reply takes as long as for a real one.
_NO_ACCOUNT_HASH = f"pbkdf2_sha256${_PBKDF2_ITERATIONS}${'A' * 22}${'A' * 43}"
_fails: dict[str, list[tuple[float, str]]] = {}
_recovery_attempts: dict[str, list[float]] = {}


@dataclass(frozen=True)
class Admin:
    """Who is signed in. id 0 is the built-in main admin."""

    id: int
    username: str
    display_name: str
    role: str
    auth_version: int


def built_in_admin(credential: AdminCredential | None) -> Admin:
    return Admin(
        0, BUILT_IN_USERNAME, "Main admin", "main_admin", credential.auth_version if credential else 0
    )


def account_admin(account: AdminAccount) -> Admin:
    return Admin(
        account.id, account.username, account.display_name, account.role, account.auth_version
    )


def _key(settings: Settings) -> bytes:
    return (settings.admin_secret or f"derived:{settings.admin_password}").encode()


def make_token(
    settings: Settings, now: float | None = None, auth_version: int = 0, account_id: int = 0
) -> str:
    issued_at = time.time() if now is None else now
    expires = int(issued_at + settings.admin_session_hours * 3600)
    payload = f"{expires}.{account_id}.{auth_version}"
    signature = hmac.new(_key(settings), payload.encode(), hashlib.sha256).hexdigest()
    return f"{payload}.{signature}"


def token_valid(
    settings: Settings,
    token: str | None,
    now: float | None = None,
    auth_version: int = 0,
    account_id: int = 0,
) -> bool:
    if not token:
        return False
    parts = token.split(".")
    if len(parts) != 4:
        return False
    expires, account, version, signature = parts
    if not expires.isdigit():
        return False
    payload = f"{expires}.{account}.{version}"
    expected = hmac.new(_key(settings), payload.encode(), hashlib.sha256).hexdigest()
    current_time = time.time() if now is None else now
    return (
        hmac.compare_digest(signature, expected)
        and account == str(account_id)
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


def token_account_id(token: str | None) -> int:
    """Which account a token claims to be for. Not proof: check it with token_valid."""
    parts = (token or "").split(".")
    return int(parts[1]) if len(parts) == 4 and re.fullmatch(r"[0-9]{1,9}", parts[1]) else 0


def recovery_email_signature(settings: Settings, email: str) -> str:
    return hmac.new(
        settings.admin_secret.encode(), f"admin-recovery-email:{email}".encode(), hashlib.sha256
    ).hexdigest()


def with_recovery_email(db: Session, settings: Settings) -> Settings:
    """The settings with the address saved on the admin page, if one was saved under this secret."""
    try:
        saved = db.get(AdminRecoveryEmail, 1)
    except ProgrammingError as exc:
        raise _needs_update("add_admin_accounts.sql", exc) from exc
    if saved is None or not settings.admin_secret or not hmac.compare_digest(
        saved.signature, recovery_email_signature(settings, saved.email)
    ):
        return settings
    return settings.model_copy(update={"admin_recovery_email": saved.email})


def too_many_fails(ip: str) -> bool:
    recent = [
        fail for fail in _fails.get(ip, []) if time.time() - fail[0] < WINDOW_SECONDS
    ]
    _fails[ip] = recent
    return len(recent) >= MAX_FAILS


def record_fail(ip: str, username: str) -> None:
    _fails.setdefault(ip, []).append((time.time(), username))


def clear_fails(ip: str, username: str) -> None:
    """Only this username's: signing in to your own account must not buy more guesses at another."""
    _fails[ip] = [fail for fail in _fails.get(ip, []) if fail[1] != username]


def too_many_recovery_requests(ip: str) -> bool:
    return too_many_requests(
        _recovery_attempts, ip, MAX_RECOVERY_REQUESTS, RECOVERY_WINDOW_SECONDS
    )


def load_credential(db: Session) -> AdminCredential | None:
    try:
        return db.get(AdminCredential, 1)
    except ProgrammingError as exc:  # MySQL's error for a missing table
        raise _needs_update("add_admin_password_recovery.sql", exc) from exc


def _needs_update(script: str, exc: ProgrammingError) -> HTTPException:
    logger.error("A table for the admin page is missing: %s", exc.orig)
    # 500, not 503: the sign-in page shows 503 as "switched off".
    return HTTPException(
        500,
        {
            "message": "The database needs an update before you can do this. Ask the "
            f"developer to run database/{script}.",
            "field": None,
        },
    )


def load_account(db: Session, username: str) -> AdminAccount | None:
    try:
        return db.scalar(select(AdminAccount).where(AdminAccount.username == username))
    except ProgrammingError as exc:
        raise _needs_update("add_admin_accounts.sql", exc) from exc


def account_password_ok(account: AdminAccount | None, given: str) -> bool:
    matches = verify_password_hash(given, account.password_hash if account else _NO_ACCOUNT_HASH)
    return matches and account is not None


def require_admin(
    request: Request,
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> Admin:
    credential = load_credential(db)
    if not settings.admin_password and credential is None:
        raise HTTPException(503, "Admin page is switched off. Set ADMIN_PASSWORD in .env.")
    if credential is not None and not settings.admin_secret:
        raise HTTPException(503, "Set ADMIN_SECRET in .env to sign admin sessions.")
    token = request.cookies.get(COOKIE)
    account_id = token_account_id(token)
    if account_id:
        account = db.get(AdminAccount, account_id)
        admin = account_admin(account) if account and account.is_active else None
    else:
        admin = built_in_admin(credential)
    if admin is None or not token_valid(
        settings, token, auth_version=admin.auth_version, account_id=admin.id
    ):
        raise HTTPException(401, "Please sign in.")
    db.info["admin"] = admin  # the change log reads this
    return admin


def require_main_admin(admin: Admin = Depends(require_admin)) -> Admin:
    if admin.role != "main_admin":
        raise HTTPException(
            403, {"message": "Only the main admin can do this.", "field": None}
        )
    return admin
