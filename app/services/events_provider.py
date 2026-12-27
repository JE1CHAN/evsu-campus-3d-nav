"""Local and optional remote providers for the campus events feed."""
import asyncio
import json
import logging
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, time as datetime_time, timezone, timedelta
from threading import Lock
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.config import get_settings
from app.models.entities import Building, CampusEvent
from app.schemas.events import EventItem, EventsFeedResponse

logger = logging.getLogger(__name__)
_CACHE: dict[tuple[str, str, bool], tuple[float, EventsFeedResponse]] = {}
_CACHE_LOCK = Lock()
_MANILA_TZ = timezone(timedelta(hours=8))
_ICS_PROPERTY = re.compile(r"^([A-Z-]+)((?:;[^:]*)?):(.*)$", re.IGNORECASE)


class CalendarFetchError(Exception):
    """An expected calendar transport or payload error."""


def _normalize(text: str) -> str:
    return re.sub(r"[^a-z0-9\s]", " ", text.lower()).strip()


def _match_building(location_text: str, buildings: list[Building]) -> Building | None:
    haystack = _normalize(location_text)
    if not haystack:
        return None

    best_match = None
    best_score = 0
    for building in buildings:
        for raw in (building.name, building.spline_object_name or ""):
            needle = _normalize(raw)
            if len(needle) < 3 or needle not in haystack:
                continue
            if len(needle) > best_score:
                best_score = len(needle)
                best_match = building
    return best_match


def _google_event_building(
    event: dict[str, Any],
    location: str,
    buildings: list[Building],
) -> Building | None:
    extended = event.get("extendedProperties")
    private = extended.get("private") if isinstance(extended, dict) else None
    raw_building_id = private.get("evsuBuildingId") if isinstance(private, dict) else None
    if raw_building_id is not None:
        try:
            building_id = int(raw_building_id)
        except (TypeError, ValueError):
            building_id = None
        if building_id is not None:
            building = next((item for item in buildings if item.id == building_id), None)
            if building:
                return building
    return _match_building(location, buildings)


def _infer_category(title: str, description: str) -> str:
    content = f"{title} {description}".lower()
    if any(
        word in content
        for word in ("[announcement]", "announcement", "advisory", "memo", "notice", "deadline")
    ):
        return "announcement"
    return "event"


def _parse_google_datetime(value: str | None) -> datetime | None:
    if not value:
        return None
    if len(value) == 10:
        return datetime.combine(
            datetime.fromisoformat(value).date(),
            datetime_time(hour=8),
            tzinfo=_MANILA_TZ,
        )
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def _fetch_google_calendar_sync() -> list[dict[str, Any]]:
    settings = get_settings()
    now_iso = datetime.now(timezone.utc).isoformat()
    params = urllib.parse.urlencode(
        {
            "key": settings.google_calendar_api_key,
            "singleEvents": "true",
            "orderBy": "startTime",
            "timeMin": now_iso,
            "maxResults": 30,
        }
    )
    calendar_id = urllib.parse.quote(settings.google_calendar_id, safe="")
    url = f"https://www.googleapis.com/calendar/v3/calendars/{calendar_id}/events?{params}"
    request = urllib.request.Request(url, headers={"Accept": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=8) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise CalendarFetchError("Unable to retrieve Google Calendar events") from exc

    if not isinstance(payload, dict):
        raise CalendarFetchError("Google Calendar returned an invalid events payload")
    items = payload.get("items", [])
    if not isinstance(items, list):
        raise CalendarFetchError("Google Calendar returned an invalid events payload")
    return items


def _unescape_ics(value: str) -> str:
    return (
        value.replace("\\n", "\n")
        .replace("\\N", "\n")
        .replace("\\,", ",")
        .replace("\\;", ";")
        .replace("\\\\", "\\")
    )


def _parse_ics_datetime(value: str, tzid: str | None = None) -> datetime | None:
    clean = value.strip()
    if not clean:
        return None

    for date_format in ("%Y%m%dT%H%M%SZ", "%Y%m%dT%H%M%S", "%Y%m%d"):
        try:
            parsed = datetime.strptime(clean, date_format)
            if clean.endswith("Z"):
                return parsed.replace(tzinfo=timezone.utc)
            if len(clean) == 8:
                parsed = parsed.replace(hour=8, tzinfo=_MANILA_TZ)
            elif tzid:
                if tzid in ("Asia/Manila", "Philippines"):
                    return parsed.replace(tzinfo=_MANILA_TZ)
                try:
                    parsed = parsed.replace(tzinfo=ZoneInfo(tzid))
                except ZoneInfoNotFoundError as exc:
                    raise CalendarFetchError(f"Unknown timezone in calendar: {tzid}") from exc
            return parsed
        except ValueError:
            continue
    return None


def _parse_ical_events(raw: str) -> list[dict[str, str]]:
    unfolded = re.sub(r"\r?\n[ \t]", "", raw)
    blocks = re.findall(r"BEGIN:VEVENT(.*?)END:VEVENT", unfolded, flags=re.IGNORECASE | re.DOTALL)
    parsed_events = []

    for block in blocks:
        fields: dict[str, tuple[dict[str, str], str]] = {}
        for line in block.splitlines():
            match = _ICS_PROPERTY.match(line)
            if not match:
                continue
            name, raw_parameters, value = match.groups()
            parameters = {}
            for parameter in raw_parameters.lstrip(";").split(";"):
                if "=" in parameter:
                    key, item = parameter.split("=", 1)
                    parameters[key.upper()] = item.strip('"')
            fields[name.upper()] = (parameters, _unescape_ics(value.strip()))

        start_parameters, start_value = fields.get("DTSTART", ({}, ""))
        start = _parse_ics_datetime(start_value, start_parameters.get("TZID"))
        if start is None:
            continue
        end_parameters, end_value = fields.get("DTEND", ({}, ""))
        end = _parse_ics_datetime(end_value, end_parameters.get("TZID"))
        parsed_events.append(
            {
                "id": fields.get("UID", ({}, start_value))[1] or start_value,
                "summary": fields.get("SUMMARY", ({}, "Untitled Campus Event"))[1],
                "location": fields.get("LOCATION", ({}, ""))[1],
                "description": fields.get("DESCRIPTION", ({}, ""))[1],
                "status": fields.get("STATUS", ({}, "TENTATIVE"))[1].upper(),
                "start": start,
                "end": end,
            }
        )
    return parsed_events


def _fetch_ical_sync() -> list[dict[str, Any]]:
    settings = get_settings()
    request = urllib.request.Request(
        settings.saso_ical_url, headers={"Accept": "text/calendar"}
    )
    try:
        with urllib.request.urlopen(request, timeout=8) as response:
            raw = response.read().decode("utf-8", errors="replace")
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        raise CalendarFetchError("Unable to retrieve the SASO calendar feed") from exc
    return _parse_ical_events(raw)


def _load_local_events(db: Session) -> list[EventItem]:
    statement = (
        select(CampusEvent)
        .options(selectinload(CampusEvent.building))
        .where(CampusEvent.is_published.is_(True))
        .order_by(CampusEvent.starts_at.asc())
    )
    rows = db.scalars(statement).all()
    return [
        EventItem(
            id=f"local-{row.id}",
            title=row.title,
            category="announcement" if row.category == "announcement" else "event",
            starts_at=row.starts_at,
            ends_at=row.ends_at,
            venue_label=row.venue_label,
            building_id=row.building_id,
            building_name=row.building.name if row.building else None,
            building_mesh_name=row.building.spline_object_name if row.building else None,
            description=row.description,
            organizer=row.organizer or "SASO",
            status="confirmed" if row.status == "confirmed" else "tentative",
            source="local",
        )
        for row in rows
    ]


def _google_items(
    raw_items: list[dict[str, Any]],
    buildings: list[Building],
    saso_confirmed: bool,
) -> list[EventItem]:
    items = []
    for event in raw_items:
        if not isinstance(event, dict) or event.get("status") == "cancelled":
            continue
        title = event.get("summary") or "Untitled Campus Event"
        description = event.get("description") or ""
        location = event.get("location") or "Campus Venue TBA"
        start_data = event.get("start") or {}
        end_data = event.get("end") or {}
        try:
            starts_at = _parse_google_datetime(start_data.get("dateTime") or start_data.get("date"))
            ends_at = _parse_google_datetime(end_data.get("dateTime") or end_data.get("date"))
        except (TypeError, ValueError):
            continue
        if starts_at is None:
            continue

        matched = _google_event_building(event, location, buildings)
        tentative = (
            not saso_confirmed
            or event.get("status") == "tentative"
            or "tentative" in title.lower()
        )
        external_id = event.get("id") or f"{starts_at.isoformat()}-{title}"
        items.append(
            EventItem(
                id=f"gcal-{external_id}",
                title=re.sub(r"^\[(announcement|tentative)\]\s*", "", title, flags=re.IGNORECASE),
                category=_infer_category(title, description),
                starts_at=starts_at,
                ends_at=ends_at,
                venue_label=location,
                building_id=matched.id if matched else None,
                building_name=matched.name if matched else None,
                building_mesh_name=matched.spline_object_name if matched else None,
                description=description or None,
                status="tentative" if tentative else "confirmed",
                source="google_calendar",
                all_day=bool(start_data.get("date")),
            )
        )
    return sorted(items, key=lambda item: item.starts_at)


def _ical_items(
    raw_items: list[dict[str, Any]],
    buildings: list[Building],
    saso_confirmed: bool,
) -> list[EventItem]:
    items = []
    for event in raw_items:
        if event["status"] == "CANCELLED":
            continue
        title = event["summary"] or "Untitled Campus Event"
        description = event["description"]
        location = event["location"] or "Campus Venue TBA"
        matched = _match_building(location, buildings)
        tentative = (
            not saso_confirmed
            or event["status"] == "TENTATIVE"
            or "tentative" in title.lower()
        )
        items.append(
            EventItem(
                id=f"ical-{event['id']}",
                title=re.sub(r"^\[(announcement|tentative)\]\s*", "", title, flags=re.IGNORECASE),
                category=_infer_category(title, description),
                starts_at=event["start"],
                ends_at=event["end"],
                venue_label=location,
                building_id=matched.id if matched else None,
                building_name=matched.name if matched else None,
                building_mesh_name=matched.spline_object_name if matched else None,
                description=description or None,
                status="tentative" if tentative else "confirmed",
                source="ical",
            )
        )
    return sorted(items, key=lambda item: item.starts_at)


def _cache_key(source: str) -> tuple[str, str, bool]:
    settings = get_settings()
    identifier = (
        settings.google_calendar_id if source == "google_calendar" else settings.saso_ical_url
    )
    return source, identifier, settings.saso_calendar_confirmed


def _get_cached_feed(
    key: tuple[str, str, bool], ttl_seconds: int
) -> EventsFeedResponse | None:
    if ttl_seconds <= 0:
        return None
    with _CACHE_LOCK:
        cached = _CACHE.get(key)
        if cached and time.monotonic() < cached[0]:
            return cached[1]
        _CACHE.pop(key, None)
    return None


def _cache_feed(
    key: tuple[str, str, bool], feed: EventsFeedResponse, ttl_seconds: int
) -> None:
    if ttl_seconds <= 0:
        return
    with _CACHE_LOCK:
        _CACHE[key] = (time.monotonic() + ttl_seconds, feed)


def invalidate_events_cache(source: str) -> None:
    if source not in ("google_calendar", "ical"):
        return
    with _CACHE_LOCK:
        _CACHE.pop(_cache_key(source), None)


def _is_over(item: EventItem, now: datetime) -> bool:
    """Past its end time or, when no end is set, past the day it starts on."""
    # shortcut: all-day calendar events end at 8 AM the next day; drop them at midnight if that matters.
    last = item.ends_at or item.starts_at
    if last.tzinfo is None:  # local entries are stored in Manila time
        last = last.replace(tzinfo=_MANILA_TZ)
    if item.ends_at is None:
        return last.astimezone(_MANILA_TZ).date() < now.astimezone(_MANILA_TZ).date()
    return last <= now


def _now() -> datetime:
    return datetime.now(timezone.utc)


async def get_campus_events(
    db: Session, category: str | None = None
) -> EventsFeedResponse:
    settings = get_settings()
    source = settings.events_source
    is_remote = source in ("google_calendar", "ical")
    cache_key = _cache_key(source) if is_remote else None
    feed = (
        _get_cached_feed(cache_key, settings.events_cache_ttl_seconds)
        if cache_key is not None
        else None
    )

    if feed is None:
        local_items = None
        if source == "local":
            items = _load_local_events(db)
            local_status = "fallback" if settings.saso_calendar_confirmed else "tentative"
            label = (
                "SASO calendar confirmed · Showing the local schedule"
                if settings.saso_calendar_confirmed
                else "Schedule preview · Pending SASO calendar confirmation"
            )
            feed = EventsFeedResponse(
                source=source,
                calendar_status=local_status,
                status_label=label,
                saso_confirmed=settings.saso_calendar_confirmed,
                items=items,
            )
        else:
            configured = (
                bool(settings.google_calendar_id and settings.google_calendar_api_key)
                if source == "google_calendar"
                else bool(settings.saso_ical_url)
            )
            if not configured:
                local_items = _load_local_events(db)
                feed = EventsFeedResponse(
                    source=source,
                    calendar_status="fallback",
                    status_label="Calendar not configured · Showing saved campus schedule",
                    saso_confirmed=settings.saso_calendar_confirmed,
                    items=local_items,
                )
            else:
                buildings = db.scalars(select(Building).order_by(Building.name)).all()
                try:
                    if source == "google_calendar":
                        raw_events = await asyncio.to_thread(_fetch_google_calendar_sync)
                        items = _google_items(
                            raw_events, buildings, settings.saso_calendar_confirmed
                        )
                    else:
                        raw_events = await asyncio.to_thread(_fetch_ical_sync)
                        items = _ical_items(
                            raw_events, buildings, settings.saso_calendar_confirmed
                        )
                    feed = EventsFeedResponse(
                        source=source,
                        calendar_status=(
                            "connected" if settings.saso_calendar_confirmed else "tentative"
                        ),
                        status_label=(
                            "SASO calendar connected"
                            if settings.saso_calendar_confirmed
                            else "SASO calendar connected · Pending office confirmation"
                        ),
                        saso_confirmed=settings.saso_calendar_confirmed,
                        last_synced_at=datetime.now(timezone.utc),
                        items=items,
                    )
                    _cache_feed(cache_key, feed, settings.events_cache_ttl_seconds)
                except CalendarFetchError as exc:
                    logger.warning(
                        "Calendar provider request failed (%s); serving local events",
                        type(exc.__cause__ or exc).__name__,
                    )
                    feed = EventsFeedResponse(
                        source=source,
                        calendar_status="fallback",
                        status_label="Calendar unreachable · Showing saved campus schedule",
                        saso_confirmed=settings.saso_calendar_confirmed,
                        items=_load_local_events(db),
                    )

    now = _now()  # checked on every request, because a cached feed can outlive an event
    return feed.model_copy(
        update={
            "items": [
                item
                for item in feed.items
                if not _is_over(item, now) and category in (None, item.category)
            ]
        }
    )
