"""Write access to the configured Google Calendar using a service account."""
import logging
from datetime import datetime, timedelta, timezone
from typing import Literal
from urllib.parse import quote

import requests
from google.auth import exceptions as google_auth_exceptions
from google.auth.transport.requests import AuthorizedSession
from google.oauth2 import service_account

from app.config import Settings
from app.schemas.admin import EventIn

logger = logging.getLogger(__name__)
_CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events"
_MANILA_TZ = timezone(timedelta(hours=8))


class GoogleCalendarWriteError(Exception):
    def __init__(self, status_code: int, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code


def _google_datetime(value: datetime) -> dict[str, str]:
    if value.tzinfo is None:
        value = value.replace(tzinfo=_MANILA_TZ)
    else:
        value = value.astimezone(_MANILA_TZ)
    return {"dateTime": value.isoformat(), "timeZone": "Asia/Manila"}


def _event_payload(body: EventIn) -> dict[str, object]:
    if body.ends_at is None:
        raise GoogleCalendarWriteError(422, "Choose an end date and time for this event.")
    summary = f"[announcement] {body.title}" if body.category == "announcement" else body.title
    return {
        "summary": summary,
        "description": body.description or "",
        "location": body.location_text or "",
        "start": _google_datetime(body.starts_at),
        "end": _google_datetime(body.ends_at),
    }


def _authorized_session(settings: Settings) -> AuthorizedSession:
    credentials = service_account.Credentials.from_service_account_file(
        settings.google_service_account_file,
        scopes=[_CALENDAR_SCOPE],
    )
    return AuthorizedSession(credentials)


def _calendar_event_url(settings: Settings, event_id: str) -> str:
    if settings.events_source != "google_calendar":
        raise GoogleCalendarWriteError(409, "Google Calendar is not the active event source.")
    if not settings.google_calendar_id or not settings.google_service_account_file:
        raise GoogleCalendarWriteError(
            503,
            "Google Calendar changes are not configured on the server.",
        )
    return (
        "https://www.googleapis.com/calendar/v3/calendars/"
        f"{quote(settings.google_calendar_id, safe='')}/events/"
        f"{quote(event_id, safe='')}"
    )


def _request(
    settings: Settings,
    event_id: str,
    method: Literal["PATCH", "DELETE"],
    payload: dict[str, object] | None = None,
) -> None:
    url = _calendar_event_url(settings, event_id)
    try:
        with _authorized_session(settings) as session:
            if method == "PATCH":
                response = session.patch(url, json=payload, timeout=10)
            else:
                response = session.delete(url, timeout=10)
    except (
        google_auth_exceptions.GoogleAuthError,
        OSError,
        ValueError,
        requests.exceptions.RequestException,
    ) as exc:
        logger.warning("Google Calendar %s failed (%s)", method, type(exc).__name__)
        raise GoogleCalendarWriteError(
            502,
            "Could not reach Google Calendar. Check the service account configuration and try again.",
        ) from exc

    if response.status_code == 404:
        raise GoogleCalendarWriteError(
            404,
            "Google Calendar event not found. Reload the Events page and try again.",
        )
    if response.status_code in (401, 403):
        raise GoogleCalendarWriteError(
            502,
            "Google Calendar denied the change. Confirm the service account has edit access.",
        )
    if 400 <= response.status_code < 500:
        raise GoogleCalendarWriteError(
            422,
            "Google Calendar rejected the change. Check the event details and try again.",
        )
    if response.status_code >= 500:
        logger.warning("Google Calendar %s returned HTTP %s", method, response.status_code)
        raise GoogleCalendarWriteError(
            502,
            "Google Calendar is temporarily unavailable. Try again.",
        )


def update_event(settings: Settings, event_id: str, body: EventIn) -> None:
    _request(settings, event_id, "PATCH", _event_payload(body))


def delete_event(settings: Settings, event_id: str) -> None:
    _request(settings, event_id, "DELETE")
