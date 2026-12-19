from datetime import datetime, timezone

import pytest

from app.config import Settings
from app.schemas.admin import EventIn
from app.services import google_calendar


class FakeResponse:
    def __init__(self, status_code):
        self.status_code = status_code


class FakeSession:
    def __init__(self, response):
        self.response = response
        self.request = None

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return None

    def patch(self, url, *, json, timeout):
        self.request = (url, json, timeout)
        return self.response

    def post(self, url, *, json, timeout):
        self.request = (url, json, timeout)
        return self.response

    def delete(self, url, *, timeout):
        self.request = (url, None, timeout)
        return self.response


def event_body(**updates):
    values = {
        "title": "Campus safety program",
        "category": "announcement",
        "starts_at": datetime(2026, 12, 11, 0, tzinfo=timezone.utc),
        "ends_at": datetime(2026, 12, 11, 4, tzinfo=timezone.utc),
        "location_text": "Dance Room, SASO Building",
        "description": "Updated details",
        "status": "confirmed",
    }
    return EventIn(**(values | updates))


def calendar_settings():
    return Settings(
        events_source="google_calendar",
        google_calendar_id="calendar@example.com",
        google_service_account_file="service-account.json",
    )


def test_update_event_patches_google_calendar_in_manila(monkeypatch):
    session = FakeSession(FakeResponse(200))
    monkeypatch.setattr(google_calendar, "_authorized_session", lambda settings: session)

    google_calendar.update_event(calendar_settings(), "google-event-1", event_body())

    url, payload, timeout = session.request
    assert url.endswith("/calendars/calendar%40example.com/events/google-event-1")
    assert timeout == 10
    assert payload["summary"] == "[announcement] Campus safety program"
    assert payload["start"] == {
        "dateTime": "2026-12-11T08:00:00+08:00",
        "timeZone": "Asia/Manila",
    }
    assert payload["end"]["dateTime"] == "2026-12-11T12:00:00+08:00"
    assert "status" not in payload


def test_create_event_posts_google_calendar_event_in_manila(monkeypatch):
    session = FakeSession(FakeResponse(200))
    monkeypatch.setattr(google_calendar, "_authorized_session", lambda settings: session)

    google_calendar.create_event(calendar_settings(), event_body())

    url, payload, timeout = session.request
    assert url.endswith("/calendars/calendar%40example.com/events")
    assert timeout == 10
    assert payload["summary"] == "[announcement] Campus safety program"
    assert payload["location"] == "Dance Room, SASO Building"
    assert payload["start"] == {
        "dateTime": "2026-12-11T08:00:00+08:00",
        "timeZone": "Asia/Manila",
    }
    assert payload["end"]["dateTime"] == "2026-12-11T12:00:00+08:00"


def test_create_event_includes_selected_building_metadata(monkeypatch):
    session = FakeSession(FakeResponse(200))
    monkeypatch.setattr(google_calendar, "_authorized_session", lambda settings: session)

    google_calendar.create_event(
        calendar_settings(),
        event_body(building_id=17),
    )

    assert session.request[1]["extendedProperties"] == {
        "private": {"evsuBuildingId": "17"}
    }


def test_update_event_reports_missing_calendar_permission(monkeypatch):
    session = FakeSession(FakeResponse(403))
    monkeypatch.setattr(google_calendar, "_authorized_session", lambda settings: session)

    with pytest.raises(google_calendar.GoogleCalendarWriteError) as error:
        google_calendar.update_event(calendar_settings(), "google-event-1", event_body())

    assert error.value.status_code == 502
    assert "edit access" in str(error.value)


def test_create_event_reports_missing_calendar(monkeypatch):
    session = FakeSession(FakeResponse(404))
    monkeypatch.setattr(google_calendar, "_authorized_session", lambda settings: session)

    with pytest.raises(google_calendar.GoogleCalendarWriteError) as error:
        google_calendar.create_event(calendar_settings(), event_body())

    assert error.value.status_code == 404
    assert "configured calendar" in str(error.value)


def test_update_event_requires_an_end_time(monkeypatch):
    session = FakeSession(FakeResponse(200))
    monkeypatch.setattr(google_calendar, "_authorized_session", lambda settings: session)

    with pytest.raises(google_calendar.GoogleCalendarWriteError) as error:
        google_calendar.update_event(
            calendar_settings(),
            "google-event-1",
            event_body(ends_at=None),
        )

    assert error.value.status_code == 422
    assert session.request is None


def test_delete_event_sends_request_to_configured_calendar(monkeypatch):
    session = FakeSession(FakeResponse(204))
    monkeypatch.setattr(google_calendar, "_authorized_session", lambda settings: session)

    google_calendar.delete_event(calendar_settings(), "google-event-1")

    assert session.request == (
        "https://www.googleapis.com/calendar/v3/calendars/calendar%40example.com/events/google-event-1",
        None,
        10,
    )
