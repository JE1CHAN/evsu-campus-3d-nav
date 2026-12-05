"""FastAPI dependency and helpers for signed, shared-password admin sessions."""
import hashlib
import hmac
import time

from fastapi import Depends, HTTPException, Request

from app.config import Settings, get_settings

COOKIE = "evsu_admin"
MAX_FAILS = 5
WINDOW_SECONDS = 300
_fails: dict[str, list[float]] = {}


def _key(settings: Settings) -> bytes:
    return (settings.admin_secret or f"derived:{settings.admin_password}").encode()


def make_token(settings: Settings, now: float | None = None) -> str:
    issued_at = time.time() if now is None else now
    expires = int(issued_at + settings.admin_session_hours * 3600)
    signature = hmac.new(_key(settings), str(expires).encode(), hashlib.sha256).hexdigest()
    return f"{expires}.{signature}"


def token_valid(settings: Settings, token: str | None, now: float | None = None) -> bool:
    if not token or "." not in token:
        return False
    expires, _, signature = token.partition(".")
    expected = hmac.new(_key(settings), expires.encode(), hashlib.sha256).hexdigest()
    current_time = time.time() if now is None else now
    return (
        hmac.compare_digest(signature, expected)
        and expires.isdigit()
        and int(expires) > current_time
    )


def password_ok(settings: Settings, given: str) -> bool:
    return bool(settings.admin_password) and hmac.compare_digest(
        given.encode(), settings.admin_password.encode()
    )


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


def require_admin(request: Request, settings: Settings = Depends(get_settings)) -> None:
    if not settings.admin_password:
        raise HTTPException(503, "Admin page is switched off. Set ADMIN_PASSWORD in .env.")
    if not token_valid(settings, request.cookies.get(COOKIE)):
        raise HTTPException(401, "Please sign in.")
