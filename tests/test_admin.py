"""Staff admin API tests using the in-memory SQLite fixture from test_api."""
from datetime import datetime

import pytest
from sqlalchemy import select
from sqlalchemy.exc import ProgrammingError

from app.config import Settings, get_settings
from app.database import get_db
from app.main import app
from app.models.entities import (
    AdminChangeLog,
    AdminCredential,
    AdminPasswordReset,
    Building,
    BuildingDirectoryStaff,
    CampusEvent,
    Faculty,
    ServiceGuide,
)
from app.routers import admin_auth
from app.routers import admin as admin_router
from app.services import admin_recovery, events_provider, google_calendar
from tests.test_api import TestSession, client, engine  # noqa: F401


@pytest.fixture()
def admin(client):
    app.dependency_overrides[get_settings] = lambda: Settings(
        admin_password="correct horse battery"
    )
    admin_auth._fails.clear()
    response = client.post(
        "/api/admin/login", json={"username": "admin", "password": "correct horse battery"}
    )
    assert response.status_code == 200
    yield client
    app.dependency_overrides.pop(get_settings, None)
    admin_auth._fails.clear()


def test_admin_is_disabled_without_password(client):
    app.dependency_overrides[get_settings] = lambda: Settings(admin_password="")
    assert client.get("/api/admin/me").status_code == 503
    assert client.post("/api/admin/login", json={"username": "admin", "password": "x"}).status_code == 503
    app.dependency_overrides.pop(get_settings, None)


def test_admin_page_and_assets_are_served(client):
    page = client.get("/admin/")
    assert page.status_code == 200
    assert "Campus admin" in page.text
    assert '../assets/agila_favicon.png' in page.text
    assert 'id="show-forgot"' in page.text
    assert 'id="forgot-form"' in page.text
    assert 'id="reset-form"' in page.text
    assert page.text.count('href="../"') == 2
    assert '<a class="btn login__kiosk" href="../">' in page.text
    assert '<a class="rail__btn" href="../" title="Back to kiosk" aria-label="Back to kiosk">' in page.text
    assert client.get("/admin/admin.js").status_code == 200
    assert client.get("/admin/admin.css").status_code == 200
    assert client.get("/assets/agila_favicon.png").status_code == 200


def test_login_is_required_and_lockout_applies(client):
    app.dependency_overrides[get_settings] = lambda: Settings(admin_password="secret")
    admin_auth._fails.clear()
    assert client.get("/api/admin/directory/rooms").status_code == 401
    assert client.get("/api/admin/services").status_code == 401
    for _ in range(admin_auth.MAX_FAILS):
        assert client.post("/api/admin/login", json={"username": "admin", "password": "wrong"}).status_code == 401
    assert client.post("/api/admin/login", json={"username": "admin", "password": "secret"}).status_code == 429
    admin_auth._fails.clear()
    app.dependency_overrides.pop(get_settings, None)


def test_signed_admin_tokens_reject_tampering_and_expiration():
    settings = Settings(admin_password="secret")
    token = admin_auth.make_token(settings, now=100)
    assert admin_auth.token_valid(settings, token, now=101)
    assert not admin_auth.token_valid(settings, token + "0", now=101)
    assert not admin_auth.token_valid(settings, token, now=100 + 8 * 3600)


def test_email_password_reset_changes_password_and_invalidates_sessions(client, monkeypatch):
    settings = Settings(
        _env_file=None,
        admin_password="correct horse battery",
        admin_secret="test-reset-signing-secret",
        admin_recovery_email="admin@example.edu",
        admin_smtp_host="smtp.example.edu",
        admin_smtp_from_email="navigator@example.edu",
    )
    app.dependency_overrides[get_settings] = lambda: settings
    admin_auth._fails.clear()
    admin_auth._recovery_attempts.clear()
    with TestSession() as db:
        db.query(AdminPasswordReset).delete()
        db.query(AdminCredential).delete()
        db.commit()

    sent_codes = []
    monkeypatch.setattr(
        admin_router,
        "send_password_reset_email",
        lambda _settings, code: sent_codes.append(code),
    )
    try:
        assert client.post(
            "/api/admin/login", json={"username": "admin", "password": "correct horse battery"}
        ).status_code == 200
        old_cookie = client.cookies.get(admin_auth.COOKIE)

        wrong_email = client.post(
            "/api/admin/forgot-password",
            json={"email": "someone@example.edu"},
        )
        matching_email = client.post(
            "/api/admin/forgot-password",
            json={"email": "ADMIN@example.edu"},
        )
        assert wrong_email.status_code == matching_email.status_code == 200
        assert wrong_email.json() == matching_email.json()
        assert len(sent_codes) == 1
        assert len(sent_codes[0]) == 6 and sent_codes[0].isdigit()

        reset_body = {
            "email": settings.admin_recovery_email,
            "code": "000000" if sent_codes[0] != "000000" else "000001",
            "new_password": "Abcdef12",
            "confirm_password": "Abcdef12",
        }
        short_password_body = {
            **reset_body,
            "code": sent_codes[0],
            "new_password": "Abcdef1",
            "confirm_password": "Abcdef1",
        }
        assert (
            client.post(
                "/api/admin/reset-password", json=short_password_body
            ).status_code
            == 422
        )
        assert client.post("/api/admin/reset-password", json=reset_body).status_code == 400
        with TestSession() as db:
            reset = db.query(AdminPasswordReset).one()
            assert reset.attempt_count == 1
            assert reset.code_hash != sent_codes[0]

        reset_body["code"] = sent_codes[0]
        assert client.post("/api/admin/reset-password", json=reset_body).status_code == 200
        assert client.post("/api/admin/reset-password", json=reset_body).status_code == 400

        with TestSession() as db:
            credential = db.get(AdminCredential, 1)
            assert credential is not None
            assert credential.password_hash != reset_body["new_password"]
            assert admin_auth.verify_password_hash(
                reset_body["new_password"], credential.password_hash
            )
            assert credential.auth_version == 1

        client.cookies.set(admin_auth.COOKIE, old_cookie)
        assert client.get("/api/admin/me").status_code == 401
        assert client.post(
            "/api/admin/login", json={"username": "admin", "password": "correct horse battery"}
        ).status_code == 401
        assert client.post(
            "/api/admin/login",
            json={"username": "admin", "password": reset_body["new_password"]},
        ).status_code == 200
    finally:
        app.dependency_overrides.pop(get_settings, None)
        admin_auth._fails.clear()
        admin_auth._recovery_attempts.clear()
        with TestSession() as db:
            db.query(AdminPasswordReset).delete()
            db.query(AdminCredential).delete()
            db.commit()


def test_forgot_password_reply_is_the_same_when_the_mail_server_is_down(client, monkeypatch):
    app.dependency_overrides[get_settings] = lambda: Settings(
        _env_file=None,
        admin_password="correct horse battery",
        admin_secret="test-reset-signing-secret",
        admin_recovery_email="admin@example.edu",
        admin_smtp_host="smtp.example.edu",
        admin_smtp_from_email="navigator@example.edu",
    )
    admin_auth._recovery_attempts.clear()
    attempts = []

    def mail_server_down(*_args, **_kwargs):
        attempts.append(1)
        raise OSError("connection refused")

    monkeypatch.setattr(admin_recovery.smtplib, "SMTP", mail_server_down)
    try:
        wrong, right = (
            client.post("/api/admin/forgot-password", json={"email": email})
            for email in ("someone@example.edu", "admin@example.edu")
        )
        assert attempts == [1]
        assert (wrong.status_code, wrong.json()) == (right.status_code, right.json())
        assert right.status_code == 200
    finally:
        app.dependency_overrides.pop(get_settings, None)
        admin_auth._recovery_attempts.clear()


def test_reset_email_contains_code_and_uses_starttls(monkeypatch):
    settings = Settings(
        _env_file=None,
        admin_secret="test-reset-signing-secret",
        admin_recovery_email="admin@example.edu",
        admin_smtp_host="smtp.example.edu",
        admin_smtp_from_email="navigator@example.edu",
    )
    messages = []
    starttls_calls = []

    class FakeSMTP:
        def __init__(self, _host, _port, timeout):
            assert timeout == 10

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return None

        def ehlo(self):
            return None

        def starttls(self, context):
            starttls_calls.append(context)

        def send_message(self, message):
            messages.append(message)
            return {}

    monkeypatch.setattr(admin_recovery.smtplib, "SMTP", FakeSMTP)
    admin_recovery.send_password_reset_email(settings, "123456")

    assert starttls_calls
    assert messages[0]["To"] == settings.admin_recovery_email
    assert "6-digit verification code is: 123456" in messages[0].get_content()

    unencrypted_mail_settings = settings.model_copy(
        update={"admin_smtp_starttls": False}
    )
    with pytest.raises(admin_recovery.AdminRecoveryEmailError):
        admin_recovery.send_password_reset_email(unencrypted_mail_settings, "token")


def test_event_crud_and_hidden_events_stay_off_public_feed(admin):
    building = admin.get("/api/admin/buildings").json()[0]
    payload = {
        "title": "  Foundation Day  ",
        "category": "announcement",
        "starts_at": "2099-01-05T09:00:00",
        "ends_at": "2099-01-05T17:00:00",
        "building_id": building["id"],
        "description": "",
        "location_text": "Main Hall",
        "organizer": "SASO",
        "status": "confirmed",
    }
    response = admin.post("/api/admin/events", json=payload)
    assert response.status_code == 201
    event = response.json()
    assert event["title"] == "Foundation Day"
    assert event["description"] is None
    assert event["building_name"] == building["name"]
    assert event["category"] == "announcement"

    public_items = admin.get("/api/events").json()["items"]
    assert f"local-{event['id']}" in [item["id"] for item in public_items]

    payload["is_published"] = False
    assert admin.put(f"/api/admin/events/{event['id']}", json=payload).status_code == 200
    public_items = admin.get("/api/events").json()["items"]
    assert f"local-{event['id']}" not in [item["id"] for item in public_items]
    assert event["id"] in [item["id"] for item in admin.get("/api/admin/events").json()]

    assert admin.delete(f"/api/admin/events/{event['id']}").status_code == 204
    assert admin.delete(f"/api/admin/events/{event['id']}").status_code == 404


def test_admin_can_edit_google_calendar_event(admin, monkeypatch):
    settings = Settings(
        admin_password="correct horse battery",
        events_source="google_calendar",
        google_calendar_id="calendar@example.com",
        google_service_account_file="service-account.json",
    )
    app.dependency_overrides[get_settings] = lambda: settings
    calls = []
    monkeypatch.setattr(
        google_calendar,
        "update_event",
        lambda settings, event_id, body: calls.append((event_id, body.title)),
    )
    monkeypatch.setattr(events_provider, "invalidate_events_cache", calls.append)

    response = admin.put(
        "/api/admin/events/google-calendar/gcal-google-1",
        json={
            "title": "Updated event",
            "category": "event",
            "starts_at": "2026-12-11T08:00:00",
            "ends_at": "2026-12-11T12:00:00",
            "location_text": "Dance Room, SASO Building",
            "description": "Updated details",
            "status": "confirmed",
        },
    )

    assert response.status_code == 204
    assert calls == [("google-1", "Updated event"), "google_calendar"]


def test_admin_can_add_google_calendar_event(admin, monkeypatch):
    settings = Settings(
        admin_password="correct horse battery",
        events_source="google_calendar",
        google_calendar_id="calendar@example.com",
        google_service_account_file="service-account.json",
    )
    app.dependency_overrides[get_settings] = lambda: settings
    building = admin.get("/api/admin/buildings").json()[0]
    calls = []
    monkeypatch.setattr(
        google_calendar,
        "create_event",
        lambda settings, body: calls.append((body.title, body.location_text)),
    )
    monkeypatch.setattr(events_provider, "invalidate_events_cache", calls.append)

    response = admin.post(
        "/api/admin/events/google-calendar",
        json={
            "title": "Campus safety program",
            "category": "event",
            "starts_at": "2099-12-11T08:00:00",
            "ends_at": "2099-12-11T12:00:00",
            "building_id": building["id"],
            "location_text": "Room 101",
            "description": "Campus safety orientation",
        },
    )

    assert response.status_code == 201
    assert calls == [
        ("Campus safety program", f"Room 101, {building['name']}"),
        "google_calendar",
    ]


def test_new_events_reject_past_start_times(admin, monkeypatch):
    settings = Settings(
        admin_password="correct horse battery",
        events_source="google_calendar",
        google_calendar_id="calendar@example.com",
        google_service_account_file="service-account.json",
    )
    app.dependency_overrides[get_settings] = lambda: settings
    calls = []
    monkeypatch.setattr(google_calendar, "create_event", calls.append)

    payload = {"title": "Past event", "starts_at": "2000-01-01T10:00:00"}
    local_response = admin.post("/api/admin/events", json=payload)
    google_response = admin.post("/api/admin/events/google-calendar", json=payload)

    assert local_response.status_code == 422
    assert local_response.json()["detail"]["field"] == "starts_at"
    assert google_response.status_code == 422
    assert google_response.json()["detail"]["field"] == "starts_at"
    assert calls == []


def test_admin_can_delete_google_calendar_event(admin, monkeypatch):
    settings = Settings(
        admin_password="correct horse battery",
        events_source="google_calendar",
        google_calendar_id="calendar@example.com",
        google_service_account_file="service-account.json",
    )
    app.dependency_overrides[get_settings] = lambda: settings
    calls = []
    monkeypatch.setattr(
        google_calendar,
        "delete_event",
        lambda settings, event_id: calls.append(event_id),
    )
    monkeypatch.setattr(events_provider, "invalidate_events_cache", calls.append)

    response = admin.delete("/api/admin/events/google-calendar/gcal-google-1")

    assert response.status_code == 204
    assert calls == ["google-1", "google_calendar"]


def test_admin_google_calendar_edit_requires_google_as_active_source(admin):
    app.dependency_overrides[get_settings] = lambda: Settings(
        admin_password="correct horse battery",
        events_source="local",
    )
    response = admin.put(
        "/api/admin/events/google-calendar/gcal-google-1",
        json={"title": "Updated event", "starts_at": "2026-12-11T08:00:00"},
    )
    assert response.status_code == 409
    assert admin.delete(
        "/api/admin/events/google-calendar/gcal-google-1"
    ).status_code == 409


def test_event_validation_checks_title_dates_and_building(admin):
    base = {"title": "Event", "starts_at": "2099-01-05T09:00:00"}
    assert admin.post("/api/admin/events", json={**base, "title": "  "}).status_code == 422
    assert admin.post(
        "/api/admin/events",
        json={**base, "ends_at": "2099-01-04T09:00:00"},
    ).status_code == 422
    assert admin.post("/api/admin/events", json={**base, "building_id": 999}).status_code == 422


def test_services_and_requirements_can_be_edited_and_added(admin):
    offices = admin.get("/api/admin/services").json()
    office = offices[0]
    service = office["services"][0]
    updated = {
        "title": "  Transcript of Records  ",
        "description": "  Request an official transcript.  ",
        "requirements": ["  Student ID  ", "Request form", "Proof of payment"],
        "processing_time": "2-4 working days",
        "fee_note": "Pay at Cashier",
    }

    response = admin.put(f"/api/admin/services/{service['id']}", json=updated)
    assert response.status_code == 200
    assert response.json()["title"] == "Transcript of Records"
    assert response.json()["requirements"] == [
        "Student ID",
        "Request form",
        "Proof of payment",
    ]

    added = admin.post(
        f"/api/admin/services/offices/{office['id']}/services",
        json={
            "title": "Certificate request",
            "requirements": ["Student ID", "Request form"],
        },
    )
    assert added.status_code == 201
    assert added.json()["office_id"] == office["id"]

    public_office = admin.get("/api/services").json()["offices"][0]
    public_services = {item["title"]: item for item in public_office["services"]}
    assert public_services["Transcript of Records"]["requirements"] == [
        "Student ID",
        "Request form",
        "Proof of payment",
    ]
    assert public_services["Certificate request"]["requirements"] == [
        "Student ID",
        "Request form",
    ]

    invalid = admin.post(
        f"/api/admin/services/offices/{office['id']}/services",
        json={"title": "  ", "requirements": ["Student ID"]},
    )
    assert invalid.status_code == 422


def test_directory_room_transfer_keeps_faculty_assignment(admin):
    with TestSession() as db:
        other = Building(name="Admin Building", spline_object_name="building_admin")
        db.add(other)
        db.commit()
        other_id = other.id

    office = next(
        room
        for room in admin.get("/api/admin/directory/rooms").json()
        if room["name"] == "Room 201 - IT Faculty Room"
    )
    assert office["faculty"] == ["Prof. Sample One"]

    response = admin.patch(
        f"/api/admin/directory/rooms/{office['id']}", json={"building_id": other_id}
    )
    assert response.status_code == 200
    assert response.json()["building_name"] == "Admin Building"
    detail = admin.get(f"/api/buildings/{other_id}").json()
    assert detail["directory_rooms"][0]["faculty"][0]["name"] == "Prof. Sample One"


def test_directory_room_delete_unassigns_faculty_without_deleting_them(admin):
    office = next(
        room
        for room in admin.get("/api/admin/directory/rooms").json()
        if room["name"] == "Room 201 - IT Faculty Room"
    )
    assert admin.delete(
        f"/api/admin/directory/rooms/{office['id']}"
    ).status_code == 204
    with TestSession() as db:
        faculty = db.query(Faculty).one()
        assert faculty.room_id is None


def test_kiosk_directory_admin_updates_canonical_rooms_and_offices(admin):
    assert admin.get("/api/admin/rooms").status_code == 404
    directory_room = next(
        room
        for room in admin.get("/api/admin/directory/rooms").json()
        if room["name"] == "ITB 203 - Computer Laboratory"
    )
    directory_office = admin.get("/api/admin/directory/offices").json()[0]
    assert directory_room["name"] == "ITB 203 - Computer Laboratory"
    assert directory_office["staff"][0]["name"] == "ENGR. SAMPLE"

    updated_room = admin.patch(
        f"/api/admin/directory/rooms/{directory_room['id']}",
        json={"name": "ITB 203 - Computer Lab", "floor": "2nd Floor"},
    )
    assert updated_room.status_code == 200
    added_room = admin.post(
        "/api/admin/directory/rooms",
        json={
            "building_id": directory_room["building_id"],
            "name": "Learning Commons",
            "floor": "3rd Floor",
            "sort_order": 2,
        },
    )
    assert added_room.status_code == 201

    staff_id = directory_office["staff"][0]["id"]
    updated_staff = admin.patch(
        f"/api/admin/directory/staff/{staff_id}",
        json={
            "name": "ENGR. UPDATED",
            "position": "Department Head",
            "specializations": [" Networking ", "Computer Programming"],
            "education": ["BS Information Technology"],
        },
    )
    assert updated_staff.status_code == 200
    assert updated_staff.json()["specializations"] == [
        "Networking",
        "Computer Programming",
    ]
    assert updated_staff.json()["education"] == ["BS Information Technology"]
    added_office = admin.post(
        "/api/admin/directory/offices",
        json={
            "building_id": directory_office["building_id"],
            "name": "Registrar Annex",
            "floor": "Ground Floor",
            "sort_order": 2,
        },
    )
    assert added_office.status_code == 201
    assert added_office.json()["id"] == f"registrar-annex-{directory_office['building_id']}"
    added_staff = admin.post(
        f"/api/admin/directory/offices/{added_office.json()['id']}/staff",
        json={"name": "Staff Member", "rank": "Clerk", "sort_order": 1},
    )
    assert added_staff.status_code == 201
    assert added_staff.json()["specializations"] == []
    assert added_staff.json()["education"] == []

    detail = admin.get("/api/buildings/by-object/building_it").json()
    room_names = {room["name"] for room in detail["directory_rooms"]}
    assert {"ITB 203 - Computer Lab", "Learning Commons"} <= room_names
    offices = {office["name"]: office for office in detail["directory_offices"]}
    assert offices["IT Faculty Office"]["staff"][0]["name"] == "ENGR. UPDATED"
    assert offices["Registrar Annex"]["staff"][0]["name"] == "Staff Member"

    assert admin.delete(
        f"/api/admin/directory/offices/{added_office.json()['id']}"
    ).status_code == 204
    assert admin.delete(
        f"/api/admin/directory/rooms/{added_room.json()['id']}"
    ).status_code == 204
    with TestSession() as db:
        assert db.query(BuildingDirectoryStaff).filter_by(
            office_id=added_office.json()["id"]
        ).count() == 0
    detail = admin.get("/api/buildings/by-object/building_it").json()
    assert "Learning Commons" not in [room["name"] for room in detail["directory_rooms"]]
    assert "Registrar Annex" not in [office["name"] for office in detail["directory_offices"]]


def test_service_can_be_deleted(admin):
    office = admin.get("/api/admin/services").json()[0]
    service_id = office["services"][0]["id"]
    assert admin.delete(f"/api/admin/services/{service_id}").status_code == 204
    assert admin.delete(f"/api/admin/services/{service_id}").status_code == 404
    public = admin.get("/api/services").json()["offices"][0]["services"]
    assert service_id not in [service["id"] for service in public]


def test_office_hours_and_location_edit_updates_the_kiosk(admin):
    office = admin.get("/api/admin/services").json()[0]
    body = {
        "building_id": None,
        "room_or_floor": " Window 2 ",
        "open_hour": 9,
        "close_hour": 16.5,
        "open_days": [6, 1, 2, 3],
        "hours_note": "No noon break",
    }
    url = f"/api/admin/services/offices/{office['id']}"
    saved = admin.put(url, json=body)
    assert saved.status_code == 200
    assert saved.json()["hours_note"] == "No noon break"

    public = admin.get("/api/services").json()["offices"][0]
    assert public["hours_label"] == "Mon–Wed, Sat · 9:00 AM – 4:30 PM (No noon break)"
    assert (public["open_hour"], public["close_hour"]) == (9, 16.5)
    assert public["open_days"] == [1, 2, 3, 6]
    assert public["room_or_floor"] == "Window 2"
    assert public["building_id"] is None

    for bad in (
        {"close_hour": 9},
        {"close_hour": 16.4},
        {"open_days": []},
        {"open_days": [8]},
        {"room_or_floor": " "},
        {"hours_note": "(x)"},
        {"building_id": 999},
    ):
        assert admin.put(url, json=body | bad).status_code == 422, bad


@pytest.mark.parametrize(
    ("hour", "text"),
    [(0, "12:00 AM"), (8, "8:00 AM"), (12, "12:00 PM"), (16.5, "4:30 PM"), (24, "12:00 AM")],
)
def test_clock_text(hour, text):
    assert admin_router._clock(hour) == text


def test_guide_edit_renumbers_steps_and_rejects_unknown_offices(admin):
    with TestSession() as db:
        db.scalar(select(ServiceGuide)).steps_json = "[]"
        db.commit()
    guide = admin.get("/api/admin/services/guides").json()[0]
    url = f"/api/admin/services/guides/{guide['id']}"
    step = {"office_slug": "registrar", "title": "Señor desk", "action": "Go", "bring": [" ID ", ""]}
    body = {"question_title": "Clearance?", "summary": "Two stops.", "steps": [step, step]}
    assert admin.put(url, json=body).status_code == 200

    public = admin.get("/api/services").json()["guides"][0]
    assert public["question_title"] == "Clearance?"
    assert [item["step"] for item in public["steps"]] == [1, 2]
    assert public["steps"][0]["bring"] == ["ID"]
    with TestSession() as db:
        assert "Señor" in db.scalar(select(ServiceGuide)).steps_json

    unknown = admin.put(url, json=body | {"steps": [step | {"office_slug": "nowhere"}]})
    assert unknown.status_code == 422
    assert unknown.json()["detail"]["field"] == "office_slug"
    assert admin.put(url, json=body | {"steps": []}).status_code == 422
    assert admin.get("/api/services").status_code == 200


@pytest.mark.parametrize("path", ["rooms", "offices"])
def test_display_order_too_large_for_the_database_is_rejected(admin, path):
    response = admin.post(
        f"/api/admin/directory/{path}",
        json={"building_id": 1, "name": "Big order", "sort_order": 99_999_999_999},
    )
    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"][-1] == "sort_order"


def test_sign_in_explains_a_missing_credentials_table(client, monkeypatch):
    app.dependency_overrides[get_settings] = lambda: Settings(admin_password="secret")

    def missing_table(*_args, **_kwargs):
        raise ProgrammingError("SELECT", {}, Exception("no such table"))

    monkeypatch.setattr(TestSession.class_, "get", missing_table)
    try:
        response = client.post("/api/admin/login", json={"username": "admin", "password": "secret"})
    finally:
        app.dependency_overrides.pop(get_settings, None)
    assert response.status_code == 500
    assert "add_admin_password_recovery.sql" in response.json()["detail"]["message"]


def test_building_rename_preserves_map_object_name_and_rejects_duplicate(admin):
    building = admin.get("/api/admin/buildings").json()[0]
    response = admin.patch(
        f"/api/admin/buildings/{building['id']}",
        json={"name": "College of Computing", "spline_object_name": "changed"},
    )
    assert response.status_code == 200
    assert response.json()["spline_object_name"] == "building_it"
    assert admin.get("/api/buildings/by-object/building_it").json()["name"] == "College of Computing"

    with TestSession() as db:
        db.add(Building(name="Library", spline_object_name="building_library"))
        db.commit()
    collision = admin.patch(
        f"/api/admin/buildings/{building['id']}", json={"name": "Library"}
    )
    assert collision.status_code == 409
    assert admin.patch(
        f"/api/admin/buildings/{building['id']}", json={"name": " "}
    ).status_code == 422


def test_nonlocal_events_cannot_be_edited_from_admin(admin):
    with TestSession() as db:
        event = CampusEvent(
            title="Calendar event",
            category="event",
            starts_at=datetime(2099, 1, 5, 9),
            venue_label="Campus",
            source="ical",
            external_id="calendar-event",
        )
        db.add(event)
        db.commit()
        event_id = event.id
    assert admin.put(
        f"/api/admin/events/{event_id}",
        json={"title": "Changed", "starts_at": "2099-01-05T09:00:00"},
    ).status_code == 404


def test_sign_in_cookie_ends_with_the_browser_and_sign_out_removes_it(admin):
    cookie = admin.post(
        "/api/admin/login", json={"username": "admin", "password": "correct horse battery"}
    ).headers["set-cookie"].lower()
    assert "max-age" not in cookie and "expires" not in cookie
    assert admin.get("/api/admin/me").status_code == 200
    admin.post("/api/admin/logout")
    assert admin.get("/api/admin/me").status_code == 401


MAIN_PASSWORD = "correct horse battery"


def _login(client, username, password):
    return client.post("/api/admin/login", json={"username": username, "password": password})


@pytest.fixture()
def staff(admin):
    """Signed in as staff account 1, "maria". `admin` is the same client."""
    app.dependency_overrides[get_settings] = lambda: Settings(
        _env_file=None, admin_password=MAIN_PASSWORD, admin_secret="signing-secret"
    )
    assert _login(admin, "admin", MAIN_PASSWORD).status_code == 200
    created = admin.post(
        "/api/admin/accounts",
        json={"username": " Maria ", "display_name": "Maria Santos", "password": "first-pass"},
    )
    assert created.status_code == 201
    assert created.json() == {
        "id": 1, "username": "maria", "display_name": "Maria Santos", "role": "staff", "is_active": True,
    }
    assert _login(admin, "MARIA", "first-pass").json()["role"] == "staff"
    return admin


def test_staff_can_edit_content_but_not_accounts_rooms_or_buildings(staff):
    building = staff.get("/api/admin/buildings").json()[0]["id"]
    office = staff.get("/api/admin/services").json()[0]["id"]
    event = {"title": "Fair", "starts_at": "2099-01-05T09:00:00"}
    assert staff.post("/api/admin/events", json=event).status_code == 201
    assert staff.post(
        f"/api/admin/services/offices/{office}/services", json={"title": "ID"}
    ).status_code == 201
    assert staff.post(
        "/api/admin/directory/offices", json={"building_id": building, "name": "New Office"}
    ).status_code == 201

    room = staff.get("/api/admin/directory/rooms").json()[0]["id"]
    for method, path, body in [
        ("PATCH", f"/buildings/{building}", {"name": "Hacked"}),
        ("POST", "/directory/rooms", {"building_id": building, "name": "Hacked"}),
        ("PATCH", f"/directory/rooms/{room}", {"name": "Hacked"}),
        ("DELETE", f"/directory/rooms/{room}", None),
        ("GET", "/accounts", None),
        ("POST", "/accounts", {"username": "eve", "display_name": "Eve", "password": "first-pass"}),
        ("PATCH", "/accounts/1", {"role": "main_admin"}),
        ("POST", "/accounts/1/password", {"password": "first-pass"}),
        ("GET", "/log", None),
        ("GET", "/recovery-email", None),
        ("PUT", "/recovery-email", {"email": "eve@example.edu", "current_password": "first-pass"}),
    ]:
        assert staff.request(method, f"/api/admin{path}", json=body).status_code == 403, path


def test_turning_an_account_off_signs_it_out_at_once(staff):
    cookie = staff.cookies.get(admin_auth.COOKIE)
    _login(staff, "admin", MAIN_PASSWORD)
    assert staff.patch("/api/admin/accounts/1", json={"is_active": False}).status_code == 200
    staff.cookies.clear()
    headers = {"Cookie": f"{admin_auth.COOKIE}={cookie}"}
    assert staff.get("/api/admin/me", headers=headers).status_code == 401
    assert _login(staff, "maria", "first-pass").status_code == 403
    assert _login(staff, "maria", "wrong").status_code == 401

    _login(staff, "admin", MAIN_PASSWORD)
    staff.patch("/api/admin/accounts/1", json={"is_active": True})
    staff.cookies.clear()
    assert staff.get("/api/admin/me", headers=headers).status_code == 401  # the old sign-in stays dead
    assert _login(staff, "maria", "first-pass").status_code == 200


def test_main_admin_resets_a_staff_password(staff):
    cookie = staff.cookies.get(admin_auth.COOKIE)
    _login(staff, "admin", MAIN_PASSWORD)
    assert staff.post("/api/admin/accounts/1/password", json={"password": "second-pass"}).status_code == 204
    staff.cookies.clear()
    assert staff.get(
        "/api/admin/me", headers={"Cookie": f"{admin_auth.COOKIE}={cookie}"}
    ).status_code == 401
    assert _login(staff, "maria", "first-pass").status_code == 401
    assert _login(staff, "maria", "second-pass").status_code == 200


@pytest.mark.parametrize("username, old", [("maria", "first-pass"), ("admin", MAIN_PASSWORD)])
def test_own_password_change_keeps_this_sign_in_and_ends_others(staff, username, old):
    _login(staff, username, old)
    other = staff.cookies.get(admin_auth.COOKIE)
    body = {"current_password": "wrong", "new_password": "brand-new-pass"}
    assert staff.post("/api/admin/me/password", json=body).status_code == 422
    body["current_password"] = old
    assert staff.post("/api/admin/me/password", json=body).status_code == 204
    assert staff.get("/api/admin/me").json()["username"] == username
    staff.cookies.clear()
    assert staff.get(
        "/api/admin/me", headers={"Cookie": f"{admin_auth.COOKIE}={other}"}
    ).status_code == 401
    assert _login(staff, username, old).status_code == 401
    assert _login(staff, username, "brand-new-pass").status_code == 200


def test_change_log_shows_who_changed_what(staff):
    office = staff.get("/api/admin/services").json()[0]["id"]
    staff.put(f"/api/admin/services/offices/{office}", json={
        "building_id": None, "room_or_floor": "Window 2", "open_hour": 8, "close_hour": 16.5,
        "open_days": [1, 2, 3, 4, 5],
    })
    service = staff.get("/api/admin/services").json()[0]["services"][0]
    body = {key: service[key] for key in ("title", "description", "requirements", "processing_time", "fee_note")}
    path = f"/api/admin/services/{service['id']}"
    staff.put(path, json=body)  # nothing changed, so nothing is logged
    staff.put(path, json={**body, "requirements": ["Student ID"]})
    staff.delete(path)
    assert staff.put(path, json=body).status_code == 404  # a refused edit is not logged

    _login(staff, "admin", MAIN_PASSWORD)
    staff.post("/api/admin/accounts/1/password", json={"password": "second-pass"})
    log = staff.get("/api/admin/log?username=maria").json()
    assert [(entry["action"], entry["item_type"]) for entry in log] == [
        ("Deleted", "service"), ("Edited", "service"), ("Edited", "office hours"),
    ]
    assert log[1]["display_name"] == "Maria Santos"
    assert log[1]["changes"] == [
        {"field": "Requirements", "from": "Student ID\nRequest form", "to": "Student ID"}
    ]
    assert {"field": "Building", "from": "IT Building", "to": ""} in log[2]["changes"]
    assert log[0]["created_at"].endswith(("Z", "+00:00"))
    assert [e["id"] for e in staff.get(f"/api/admin/log?username=maria&before={log[1]['id']}").json()] == [log[2]["id"]]

    everything = staff.get("/api/admin/log").text
    assert "Reset password" in everything
    for secret in ("first-pass", "second-pass", "pbkdf2"):
        assert secret not in everything


def test_public_requests_are_not_logged(client):
    client.post("/api/chat", json={"question": "Where is the registrar?"})
    with TestSession() as db:
        assert db.query(AdminChangeLog).count() == 0


def test_account_rules(staff):
    new = {"username": "ben", "display_name": "Ben", "password": "first-pass", "role": "main_admin"}
    _login(staff, "admin", MAIN_PASSWORD)
    for username, status in [("admin", 409), ("Maria", 409), ("a b", 422), ("ben", 201)]:
        assert staff.post("/api/admin/accounts", json={**new, "username": username}).status_code == status
    assert staff.patch("/api/admin/accounts/0", json={"is_active": False}).status_code == 409
    _login(staff, "ben", "first-pass")
    assert staff.patch("/api/admin/accounts/2", json={"is_active": False}).status_code == 409  # own
    assert staff.patch("/api/admin/accounts/0", json={"is_active": False}).status_code == 404  # built in
    assert staff.patch("/api/admin/accounts/1", json={"display_name": " "}).status_code == 422


def test_accounts_need_a_signing_secret(admin):
    app.dependency_overrides[get_settings] = lambda: Settings(
        _env_file=None, admin_password=MAIN_PASSWORD
    )
    response = admin.post(
        "/api/admin/accounts",
        json={"username": "maria", "display_name": "Maria", "password": "first-pass"},
    )
    assert response.status_code == 409
    assert "ADMIN_SECRET" in response.json()["detail"]["message"]


def test_signing_in_to_your_own_account_does_not_buy_more_guesses(staff):
    for _ in range(admin_auth.MAX_FAILS - 1):
        assert _login(staff, "admin", "guess").status_code == 401
    assert _login(staff, "maria", "first-pass").status_code == 200
    assert _login(staff, "admin", "guess").status_code == 401
    assert _login(staff, "admin", MAIN_PASSWORD).status_code == 429


def test_sign_in_explains_missing_account_tables(client):
    app.dependency_overrides[get_settings] = lambda: Settings(admin_password="secret")
    admin_auth._fails.clear()

    class NoTables(TestSession.class_):
        def scalar(self, *_args, **_kwargs):
            raise ProgrammingError("SELECT", {}, Exception("no such table"))

    app.dependency_overrides[get_db] = lambda: NoTables(bind=engine)
    response = _login(client, "admin", "secret")
    assert response.status_code == 500
    assert "add_admin_accounts.sql" in response.json()["detail"]["message"]


def test_main_admin_changes_the_recovery_email(admin, monkeypatch):
    def use(secret):
        app.dependency_overrides[get_settings] = lambda: Settings(
            _env_file=None, admin_password=MAIN_PASSWORD, admin_secret=secret,
            admin_recovery_email="old@example.edu", admin_smtp_host="smtp.example.edu",
            admin_smtp_from_email="navigator@example.edu",
        )
        admin_auth._recovery_attempts.clear()
        assert _login(admin, "admin", MAIN_PASSWORD).status_code == 200

    codes, warned = [], []
    monkeypatch.setattr(
        admin_router, "send_password_reset_email",
        lambda settings, code: codes.append((settings.admin_recovery_email, code)),
    )
    monkeypatch.setattr(
        admin_router, "send_recovery_email_changed",
        lambda settings, username: warned.append((settings.admin_recovery_email, username)),
    )
    use("signing-secret")
    url = "/api/admin/recovery-email"
    assert admin.get(url).json() == {"email": "old@example.edu", "mail_ready": True}
    admin.post("/api/admin/forgot-password", json={"email": "old@example.edu"})

    body = {"email": "new@example.edu", "current_password": "wrong"}
    refused = admin.put(url, json=body)
    assert refused.status_code == 422
    assert refused.json()["detail"]["field"] == "current_password"
    assert admin.get(url).json()["email"] == "old@example.edu"
    assert admin.put(url, json={**body, "email": "no", "current_password": MAIN_PASSWORD}).status_code == 422
    assert admin.put(url, json={**body, "current_password": MAIN_PASSWORD}).status_code == 204
    assert admin.get(url).json()["email"] == "new@example.edu"
    assert warned == [("old@example.edu", "admin")]
    entry = admin.get("/api/admin/log").json()[0]
    assert entry["action"] == "Changed recovery email"
    assert entry["changes"] == [
        {"field": "Recovery email", "from": "old@example.edu", "to": "new@example.edu"}
    ]

    reset = {"code": codes[0][1], "new_password": "brand-new-pass", "confirm_password": "brand-new-pass"}
    for email in ("old@example.edu", "new@example.edu"):  # the code sent before the change is dead
        assert admin.post("/api/admin/reset-password", json={**reset, "email": email}).status_code == 400
    for email in ("old@example.edu", "new@example.edu"):
        admin.post("/api/admin/forgot-password", json={"email": email})
    assert [address for address, _ in codes] == ["old@example.edu", "new@example.edu"]

    use("changed-by-the-server-reset")  # the address from .env applies again
    assert admin.get(url).json()["email"] == "old@example.edu"
