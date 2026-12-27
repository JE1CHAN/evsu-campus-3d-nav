"""API tests. Run from the project root:  pytest

Uses an in-memory SQLite database and a fake Gemini, so no MySQL server or API key is needed.
This is the benefit of `Depends(get_db)`: tests can swap the database out.
"""
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import get_db
from app.main import app
from app.models.entities import (
    Base,
    Building,
    BuildingDirectoryOffice,
    BuildingDirectoryRoom,
    BuildingDirectoryStaff,
    CampusEvent,
    CampusOffice,
    Faculty,
    OfficeService,
    SearchLog,
    ServiceGuide,
    TrendingFAQ,
)
from app.config import Settings
from app.routers import chat as chat_router
from app.services import events_provider, rate_limit
engine = create_engine(
    "sqlite://",
    poolclass=StaticPool,                       # one shared in-memory DB for all connections
    connect_args={"check_same_thread": False},  # FastAPI runs sync routes in worker threads
)
TestSession = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


@pytest.fixture()
def client(monkeypatch):
    Base.metadata.create_all(engine)
    chat_router._questions.clear()
    monkeypatch.setattr(
        events_provider,
        "get_settings",
        lambda: Settings(events_source="local", saso_calendar_confirmed=False),
    )
    # The sample events are in December 2026, so the feed must not see today's date.
    monkeypatch.setattr(
        events_provider, "_now", lambda: datetime(2026, 12, 1, tzinfo=timezone.utc)
    )
    with TestSession() as db:
        it = Building(name="IT Building", spline_object_name="building_it",
                      description="Computer laboratories and IT offices.")
        lab = BuildingDirectoryRoom(
            building=it,
            name="Room 101 - Computer Laboratory 1",
            floor="1st Floor",
            sort_order=1,
        )
        office = BuildingDirectoryRoom(
            building=it,
            name="Room 201 - IT Faculty Room",
            floor="2nd Floor",
            sort_order=2,
        )
        directory_room = BuildingDirectoryRoom(
            building=it,
            name="ITB 203 - Computer Laboratory",
            floor="2nd Floor",
            sort_order=3,
        )
        directory_office = BuildingDirectoryOffice(
            id="itb-it-faculty",
            building=it,
            name="IT Faculty Office",
            floor="1st Floor",
            sort_order=1,
            staff=[
                BuildingDirectoryStaff(
                    name="ENGR. SAMPLE",
                    rank="Assistant Professor I",
                    position="Head, Information Technology Department",
                    email="sample@evsu.edu.ph",
                    avatar="",
                    specializations=["Networking"],
                    education=["BS Information Technology"],
                    sort_order=1,
                )
            ],
        )
        registrar = CampusOffice(
            slug="registrar",
            name="Office of the Campus Registrar",
            category="records",
            what_it_does="Handles enrollment records and student transcripts.",
            hours_label="Mon-Fri 8:00 AM-5:00 PM",
            open_hour=8,
            close_hour=17,
            open_days="1,2,3,4,5",
            room_or_floor="Ground Floor, Window 1",
            building=it,
            sort_order=1,
            services=[
                OfficeService(
                    title="Transcript of Records (TOR)",
                    description="Request an official transcript.",
                    requirements_json='["Student ID", "Request form"]',
                    processing_time="3-5 working days",
                    fee_note="Paid at Cashier",
                    sort_order=1,
                )
            ],
        )
        db.add_all([it, lab, office, directory_room, directory_office,
                    Faculty(name="Prof. Sample One", department="Information Technology",
                            room=office, schedule="Mon/Wed 9-11"),
                    registrar,
                    ServiceGuide(
                        slug="clearance",
                        question_title="How do I get a clearance?",
                        summary="Complete clearance in one stop.",
                        steps_json=(
                            '[{"step":1,"office_slug":"registrar","title":"Submit the form",'
                            '"action":"Submit your signed form.","bring":["Student ID"]}]'
                        ),
                    ),
                    CampusEvent(
                        title="Orientation",
                        category="event",
                        starts_at=datetime(2026, 12, 8, 8, 30),
                        venue_label="IT Building",
                        building=it,
                    ),
                    CampusEvent(
                        title="Scholarship Renewal",
                        category="announcement",
                        starts_at=datetime(2026, 12, 10, 9),
                        venue_label="IT Building, Room 204",
                        building=it,
                    ),
                    TrendingFAQ(clustered_topic="where is the registrar", frequency_count=9)])
        db.commit()

    def override_get_db():
        with TestSession() as db:
            yield db

    app.dependency_overrides[get_db] = override_get_db
    captured = {}

    def fake_gemini(prompt: str) -> str:
        captured["prompt"] = prompt
        return "The computer lab is in the IT Building, Room 101."

    monkeypatch.setattr(chat_router, "ask_gemini", fake_gemini)  # patch where it is USED
    # Default for these tests = the mock provider (what a fresh checkout uses). Tests can switch it.
    provider = {"value": "mock"}
    monkeypatch.setattr(chat_router, "get_settings", lambda: Settings(chat_provider=provider["value"]))
    test_client = TestClient(app)
    test_client.captured = captured
    test_client.provider = provider
    yield test_client

    app.dependency_overrides.clear()
    Base.metadata.drop_all(engine)


def test_chat_returns_answer_sources_and_logs_query(client):
    client.provider["value"] = "gemini"   # this test is about the Gemini (RAG prompt) path
    response = client.post("/api/chat", json={"question": "Where is the computer laboratory?"})
    assert response.status_code == 200
    body = response.json()
    assert "Room 101" in body["answer"]
    assert any(s["type"] == "directory_room" for s in body["sources"])

    # RAG: the DB row must have been injected into the prompt Gemini receives
    assert "Computer Laboratory 1" in client.captured["prompt"]
    assert '[MAP ACTION] The chat displays a "Show IT Building on map" button.' in client.captured["prompt"]
    # ML feed: the question must be logged
    with TestSession() as db:
        assert db.scalars(select(SearchLog.user_query)).all() == ["Where is the computer laboratory?"]


def test_chat_rag_includes_office_services_and_guide_context(client):
    client.provider["value"] = "gemini"
    response = client.post("/api/chat", json={"question": "How do I get a clearance?"})
    assert response.status_code == 200
    assert "[CAMPUS OFFICE] Office of the Campus Registrar" in client.captured["prompt"]
    assert "[OFFICE SERVICE] Office of the Campus Registrar — Transcript of Records (TOR)" in client.captured["prompt"]
    assert "[SERVICE GUIDE] How do I get a clearance?" in client.captured["prompt"]
    assert {source["type"] for source in response.json()["sources"]} >= {
        "office",
        "service",
        "guide",
    }


def test_chat_retrieves_building_directory_rooms(client):
    client.provider["value"] = "gemini"

    response = client.post("/api/chat", json={"question": "Where is ITB 203?"})

    assert response.status_code == 200
    assert (
        "[BUILDING DIRECTORY ROOM] IT Building | ITB 203 - Computer Laboratory | "
        "floor: 2nd Floor"
    ) in client.captured["prompt"]
    assert any(source["type"] == "directory_room" for source in response.json()["sources"])

    selected_building_response = client.post(
        "/api/chat",
        json={"question": "What rooms are here?", "building_id": 1},
    )
    assert selected_building_response.status_code == 200
    assert "[BUILDING DIRECTORY ROOM] IT Building | ITB 203 - Computer Laboratory" in (
        client.captured["prompt"]
    )


def test_chat_answers_and_maps_to_matching_directory_room(client):
    with TestSession() as db:
        old_technology = Building(
            name="Old Technology Building",
            spline_object_name="building_old_technology",
            description="Older technology building.",
        )
        db.add_all(
            [
                BuildingDirectoryRoom(
                    building=old_technology,
                    name="BIOLOGY LABORATORY",
                    floor="",
                    sort_order=1,
                ),
                BuildingDirectoryRoom(
                    building=old_technology,
                    name="BTVTED-FSM LABORATORY ROOM",
                    floor="",
                    sort_order=10,
                ),
            ]
        )
        db.flush()
        building_id = old_technology.id
        db.commit()

    client.provider["value"] = "gemini"
    response = client.post(
        "/api/chat",
        json={"question": "Where is BTVTED lab?", "building_id": building_id},
    )

    assert response.status_code == 200
    assert response.json()["show_on_map"]["name"] == "Old Technology Building"
    assert client.captured["prompt"].index("BTVTED-FSM LABORATORY ROOM") < (
        client.captured["prompt"].index("BIOLOGY LABORATORY")
    )

    client.provider["value"] = "mock"
    mock_response = client.post(
        "/api/chat",
        json={"question": "Where is BTVTED lab?", "building_id": building_id},
    )

    assert "BTVTED-FSM LABORATORY ROOM" in mock_response.json()["answer"]
    assert mock_response.json()["show_on_map"]["name"] == "Old Technology Building"


def test_chat_map_target_prefers_direct_office_match_over_guide_step(client):
    with TestSession() as db:
        academic = Building(
            name="Academic Building",
            spline_object_name="building_academic",
            description="Academic programs and faculty offices.",
        )
        db.add(
            CampusOffice(
                slug="department",
                name="Department / College Dean's Office",
                category="academics",
                what_it_does="Handles academic programs.",
                hours_label="Mon-Fri 8:00 AM-5:00 PM",
                open_hour=8,
                close_hour=17,
                open_days="1,2,3,4,5",
                room_or_floor="1st Floor",
                building=academic,
                sort_order=0,
            )
        )
        guide = db.scalar(select(ServiceGuide).where(ServiceGuide.slug == "clearance"))
        guide.steps_json = (
            '[{"step":1,"office_slug":"department","title":"Department sign-off"},'
            '{"step":2,"office_slug":"registrar","title":"Submit to registrar"}]'
        )
        db.commit()

    client.provider["value"] = "gemini"
    response = client.post(
        "/api/chat",
        json={"question": "Where can I find the registrar office?"},
    )

    assert response.status_code == 200
    assert response.json()["show_on_map"]["name"] == "IT Building"


def test_chat_reports_gemini_unavailability_as_503(client, monkeypatch):
    client.provider["value"] = "gemini"

    def unavailable(_prompt: str) -> str:
        raise chat_router.GeminiError("The AI service is temporarily unavailable.")

    monkeypatch.setattr(chat_router, "ask_gemini", unavailable)

    response = client.post("/api/chat", json={"question": "Where is the registrar?"})

    assert response.status_code == 503
    assert response.json()["detail"] == "The AI service is temporarily unavailable."


def test_chat_limits_questions_per_address_and_recovers(client, monkeypatch):
    now = [1000.0]
    monkeypatch.setattr(rate_limit.time, "time", lambda: now[0])
    ask = {"question": "Where is the registrar?"}

    for _ in range(chat_router.MAX_QUESTIONS):
        assert client.post("/api/chat", json=ask).status_code == 200
    blocked = client.post("/api/chat", json=ask)

    assert blocked.status_code == 429
    assert "wait a minute" in blocked.json()["detail"]
    with TestSession() as db:  # a refused question is not logged, so it cannot skew trending FAQs
        assert len(db.scalars(select(SearchLog)).all()) == chat_router.MAX_QUESTIONS

    other = TestClient(app, client=("10.0.0.2", 50000))
    assert other.post("/api/chat", json=ask).status_code == 200

    now[0] += chat_router.WINDOW_SECONDS
    assert client.post("/api/chat", json=ask).status_code == 200


def test_chat_rejects_invalid_payload(client):
    assert client.post("/api/chat", json={"question": " "}).status_code == 422
    assert client.post("/api/chat", json={"question": "x" * 501}).status_code == 422
    assert client.post("/api/chat", json={"question": "hello", "building_id": 0}).status_code == 422


def test_building_by_spline_object_includes_directory_rooms_and_faculty(client):
    response = client.get("/api/buildings/by-object/building_it")
    assert response.status_code == 200
    body = response.json()
    assert body["name"] == "IT Building"
    rooms = {room["name"]: room for room in body["directory_rooms"]}
    assert rooms["Room 201 - IT Faculty Room"]["faculty"][0]["name"] == "Prof. Sample One"
    assert rooms["ITB 203 - Computer Laboratory"]["floor"] == "2nd Floor"
    assert body["directory_offices"][0]["id"] == "itb-it-faculty"
    assert body["directory_offices"][0]["staff"][0]["email"] == "sample@evsu.edu.ph"
    assert body["directory_offices"][0]["staff"][0]["specializations"] == ["Networking"]
    assert body["directory_offices"][0]["staff"][0]["education"] == [
        "BS Information Technology"
    ]


def test_offices_list_has_every_office_on_the_map_by_name(client):
    with TestSession() as db:
        db.add_all([
            BuildingDirectoryOffice(id="itb-accounting", building_id=1, name="Accounting Office"),
            BuildingDirectoryOffice(id="off-map", name="Annex Office",
                                    building=Building(name="Annex")),
        ])
        db.commit()
    offices = client.get("/api/buildings/offices").json()
    assert [office["name"] for office in offices] == ["Accounting Office", "IT Faculty Office"]
    assert offices[1]["id"] == "itb-it-faculty"
    assert offices[1]["floor"] == "1st Floor"
    assert offices[1]["building"]["spline_object_name"] == "building_it"


def test_unknown_building_returns_404(client):
    assert client.get("/api/buildings/by-object/building_nope").status_code == 404
    assert client.get("/api/buildings/999").status_code == 404


def test_trending_faqs(client):
    body = client.get("/api/faqs/trending").json()
    assert body[0]["clustered_topic"] == "where is the registrar"


def test_security_headers_apply_to_api_and_frontend(client):
    for response in (client.get("/api/health"), client.get("/")):
        assert response.headers["X-Content-Type-Options"] == "nosniff"
        assert response.headers["X-Frame-Options"] == "DENY"
        assert response.headers["Referrer-Policy"] == "strict-origin-when-cross-origin"
        assert response.headers["Permissions-Policy"] == "camera=(), microphone=()"


def test_services_directory_serializes_offices_guides_and_building_mesh(client):
    response = client.get("/api/services")
    assert response.status_code == 200
    body = response.json()
    registrar = body["offices"][0]
    assert registrar["slug"] == "registrar"
    assert registrar["open_days"] == [1, 2, 3, 4, 5]
    assert registrar["building_name"] == "IT Building"
    assert registrar["building_mesh_name"] == "building_it"
    assert registrar["services"][0]["requirements"] == ["Student ID", "Request form"]
    assert body["guides"][0]["steps"][0]["office_name"] == "Office of the Campus Registrar"
    assert body["guides"][0]["steps"][0]["building_mesh_name"] == "building_it"


def test_services_directory_filters_and_reports_missing_guides(client):
    response = client.get("/api/services?category=records&q=transcript")
    assert response.status_code == 200
    assert [office["slug"] for office in response.json()["offices"]] == ["registrar"]
    assert client.get("/api/services/guides/missing").status_code == 404


def test_services_directory_rejects_malformed_persisted_json(client):
    with TestSession() as db:
        guide = db.scalar(select(ServiceGuide).where(ServiceGuide.slug == "clearance"))
        guide.steps_json = "not-json"
        db.commit()
    response = client.get("/api/services")
    assert response.status_code == 500
    assert "Stored campus services data is invalid" in response.json()["detail"]


def test_events_feed_returns_local_entries_and_filters_by_category(client):
    response = client.get("/api/events")
    assert response.status_code == 200
    body = response.json()
    assert body["source"] == "local"
    assert body["calendar_status"] == "tentative"
    assert body["status_label"] == "Schedule preview · Pending SASO calendar confirmation"
    assert [item["title"] for item in body["items"]] == [
        "Orientation",
        "Scholarship Renewal",
    ]
    assert body["items"][0]["building_mesh_name"] == "building_it"
    assert body["items"][0]["status"] == "tentative"

    filtered = client.get("/api/events?category=announcement")
    assert [item["title"] for item in filtered.json()["items"]] == ["Scholarship Renewal"]
    assert client.get("/api/events?category=invalid").status_code == 422


def test_events_feed_hides_events_that_are_over(client, monkeypatch):
    with TestSession() as db:
        renewal = db.scalar(select(CampusEvent).where(CampusEvent.title == "Scholarship Renewal"))
        renewal.ends_at = datetime(2026, 12, 12, 17)
        db.commit()

    def titles_at(*utc):
        monkeypatch.setattr(
            events_provider, "_now", lambda: datetime(*utc, tzinfo=timezone.utc)
        )
        return [item["title"] for item in client.get("/api/events").json()["items"]]

    # Manila is UTC+8. Orientation has no end time, so it stays until its day is over.
    assert titles_at(2026, 12, 8, 15, 59) == ["Orientation", "Scholarship Renewal"]
    assert titles_at(2026, 12, 8, 16, 0) == ["Scholarship Renewal"]
    assert titles_at(2026, 12, 12, 8, 59) == ["Scholarship Renewal"]
    assert titles_at(2026, 12, 12, 9, 0) == []


def test_google_events_are_tentative_until_saso_confirms_and_match_buildings(client, monkeypatch):
    it_building = next(
        building
        for building in client.get("/api/buildings").json()
        if building["name"] == "IT Building"
    )
    monkeypatch.setattr(
        events_provider,
        "get_settings",
        lambda: Settings(
            events_source="google_calendar",
            google_calendar_id="calendar@example.com",
            google_calendar_api_key="test-key",
            saso_calendar_confirmed=False,
            events_cache_ttl_seconds=0,
        ),
    )
    monkeypatch.setattr(
        events_provider,
        "_fetch_google_calendar_sync",
        lambda: [
            {
                "id": "google-1",
                "summary": "[announcement] Scholarship renewal",
                "location": "IT Building, Room 204",
                "start": {"dateTime": "2026-12-10T09:00:00+08:00"},
                "end": {"dateTime": "2026-12-10T17:00:00+08:00"},
                "status": "confirmed",
            },
            {
                "id": "google-all-day",
                "summary": "Campus closure",
                "start": {"date": "2026-12-12"},
                "end": {"date": "2026-12-13"},
                "status": "confirmed",
            },
            {
                "id": "google-selected-building",
                "summary": "Campus safety program",
                "location": "Room 101",
                "extendedProperties": {
                    "private": {"evsuBuildingId": str(it_building["id"])}
                },
                "start": {"dateTime": "2026-12-14T09:00:00+08:00"},
                "end": {"dateTime": "2026-12-14T10:00:00+08:00"},
                "status": "confirmed",
            },
        ],
    )

    body = client.get("/api/events").json()
    item = body["items"][0]
    assert body["source"] == "google_calendar"
    assert body["calendar_status"] == "tentative"
    assert item["title"] == "Scholarship renewal"
    assert item["category"] == "announcement"
    assert item["building_name"] == "IT Building"
    assert item["building_mesh_name"] == "building_it"
    assert item["status"] == "tentative"
    assert item["source"] == "google_calendar"
    assert body["items"][1]["all_day"] is True
    assert body["items"][2]["building_id"] == it_building["id"]
    assert body["items"][2]["building_mesh_name"] == "building_it"


def test_calendar_provider_failure_falls_back_to_saved_events(client, monkeypatch):
    monkeypatch.setattr(
        events_provider,
        "get_settings",
        lambda: Settings(
            events_source="google_calendar",
            google_calendar_id="calendar@example.com",
            google_calendar_api_key="test-key",
            events_cache_ttl_seconds=0,
        ),
    )

    def fail_fetch():
        raise events_provider.CalendarFetchError("Calendar unavailable")

    monkeypatch.setattr(events_provider, "_fetch_google_calendar_sync", fail_fetch)
    body = client.get("/api/events").json()

    assert body["source"] == "google_calendar"
    assert body["calendar_status"] == "fallback"
    assert body["status_label"] == "Calendar unreachable · Showing saved campus schedule"
    assert [item["source"] for item in body["items"]] == ["local", "local"]


def test_ical_feed_parses_all_day_events(client, monkeypatch):
    monkeypatch.setattr(
        events_provider,
        "get_settings",
        lambda: Settings(
            events_source="ical",
            saso_ical_url="https://calendar.example.com/saso.ics",
            events_cache_ttl_seconds=0,
        ),
    )
    monkeypatch.setattr(
        events_provider,
        "_fetch_ical_sync",
        lambda: events_provider._parse_ical_events(
            "BEGIN:VCALENDAR\r\n"
            "BEGIN:VEVENT\r\n"
            "UID:briefing-1\r\n"
            "DTSTART;VALUE=DATE:20261215\r\n"
            "SUMMARY:Leadership briefing\r\n"
            "LOCATION:IT Building\r\n"
            "END:VEVENT\r\n"
            "BEGIN:VEVENT\r\n"
            "UID:briefing-2\r\n"
            "DTSTART;TZID=Asia/Manila:20261215T133000\r\n"
            "SUMMARY:Afternoon briefing\r\n"
            "LOCATION:IT Building\r\n"
            "END:VEVENT\r\n"
            "END:VCALENDAR\r\n"
        ),
    )

    body = client.get("/api/events").json()
    item = body["items"][0]
    timed_item = body["items"][1]
    assert item["title"] == "Leadership briefing"
    assert item["starts_at"] == "2026-12-15T08:00:00+08:00"
    assert item["building_name"] == "IT Building"
    assert item["source"] == "ical"
    assert item["status"] == "tentative"
    assert timed_item["starts_at"] == "2026-12-15T13:30:00+08:00"


# ---- mock provider (CHAT_PROVIDER=mock) -------------------------------------------------
def test_mock_names_a_building_and_points_at_it_on_the_map(client):
    body = client.post("/api/chat", json={"question": "Find the IT Building"}).json()
    assert "IT Building" in body["answer"]
    assert body["show_on_map"] == {"building_id": 1, "object_name": "building_it", "name": "IT Building"}
    assert "prompt" not in client.captured   # Gemini was not called


def test_mock_answers_a_room_question_from_the_database(client):
    body = client.post("/api/chat", json={"question": "Where is the computer laboratory?"}).json()
    assert "Room 101" in body["answer"]
    assert body["show_on_map"]["object_name"] == "building_it"


def test_mock_fallback_has_no_sources_and_no_map_target(client):
    body = client.post("/api/chat", json={"question": "Where is the observatory?"}).json()
    assert body["sources"] == []
    assert body["show_on_map"] is None
    assert "not sure" in body["answer"].lower()


def test_mock_answers_office_and_clearance_guide_questions(client):
    office = client.post("/api/chat", json={"question": "Where is the registrar?"}).json()
    assert "Office of the Campus Registrar" in office["answer"]
    assert office["show_on_map"]["object_name"] == "building_it"

    guide = client.post("/api/chat", json={"question": "How do I get a clearance?"}).json()
    assert "Complete clearance in one stop" in guide["answer"]


def _add_campus_directory():
    """Records that used to send visitors to the wrong building, or nowhere."""
    with TestSession() as db:
        it = db.scalar(select(Building))
        old = Building(name="Old Technology Building", spline_object_name="building_old_technology",
                       description="Workshops for technical subjects.")
        new = Building(name="Technology Building", spline_object_name="building_technology",
                       description="Workshops for the technology programs.")
        business = Building(name="Business Management Building",
                            spline_object_name="building_business_management")
        db.add_all([
            old, new, business,
            BuildingDirectoryRoom(building=old, name="BIOLOGY LABORATORY", sort_order=1),
            BuildingDirectoryRoom(building=old, name="Multimedia Room 3", sort_order=2),
            BuildingDirectoryOffice(
                id="bmb-ipdo", building=business, name="IPDO",
                staff=[BuildingDirectoryStaff(name="IPDO COORDINATOR (PLACEHOLDER)")],
            ),
            BuildingDirectoryStaff(
                office_id="itb-it-faculty", name="PROF. MARC FRITZ Y. ASEO", rank="Instructor I"
            ),
            CampusOffice(
                slug="cashier", name="Cashier & Accounting Office", category="finance",
                what_it_does="Processes payments.", hours_label="Mon-Fri 8:00 AM-4:30 PM",
                open_hour=8, close_hour=16.5, room_or_floor="Ground Floor", building=it, sort_order=3,
            ),
        ])
        db.commit()


@pytest.mark.parametrize(
    ("question", "in_answer", "building"),
    [
        ("Where is the Technology Building?", "found the Technology Building", "Technology Building"),
        ("Where is the Old Technology Building?", "Old Technology", "Old Technology Building"),
        ("How do I get my TOR?", "Transcript of Records (TOR)", "IT Building"),
        ("What time does the cashier close?", "4:30 PM", "IT Building"),
        ("Where is the IPDO?", "IPDO is in the Business", "Business Management Building"),
        ("Where is Sir Aseo?", "MARC FRITZ Y. ASEO", "IT Building"),
        ("Where are the biology labs?", "BIOLOGY LABORATORY", "Old Technology Building"),
        # Tagalog, Waray, Cebuano
        ("Paano kumuha ng TOR?", "Transcript of Records (TOR)", "IT Building"),
        ("Anong oras nagsasara ang kahera?", "4:30 PM", "IT Building"),
        ("Hain it Technology Building?", "found the Technology", "Technology Building"),
        ("Hain an daan nga Technology Building?", "found the Old Technology", "Old Technology Building"),
        ("Saan ang daan papunta sa Technology Building?", "found the Technology", "Technology Building"),
        ("Hain it IT Building?", "found the IT Building", "IT Building"),
        ("Unsa orasa mo-abli ang registrar?", "Office of the Campus Registrar", "IT Building"),
        # Misspellings
        ("Where is the regstrar?", "Office of the Campus Registrar", "IT Building"),
        ("Old Technolgy bulding", "found the Old Technology", "Old Technology Building"),
    ],
)
def test_mock_answers_with_the_right_record(client, question, in_answer, building):
    _add_campus_directory()
    body = client.post("/api/chat", json={"question": question}).json()
    assert in_answer in body["answer"]
    assert body["show_on_map"]["name"] == building


@pytest.mark.parametrize(
    "question", ["Where is the parking lot?", "Who is the president?", "Saan ang simbahan?"]
)
def test_spelling_correction_leaves_unknown_places_unanswered(client, question):
    _add_campus_directory()
    body = client.post("/api/chat", json={"question": question}).json()
    assert body["show_on_map"] is None
    assert "not sure" in body["answer"].lower()


def test_gemini_context_has_directory_offices_and_only_real_staff(client):
    _add_campus_directory()
    client.provider["value"] = "gemini"

    body = client.post("/api/chat", json={"question": "Who is the IPDO coordinator?"}).json()
    assert "[BUILDING DIRECTORY OFFICE] Business Management Building | IPDO" in client.captured["prompt"]
    assert "PLACEHOLDER" not in client.captured["prompt"]
    assert body["sources"][0] == {
        "type": "directory_office", "id": "bmb-ipdo", "label": "Business Management Building — IPDO"
    }

    client.post("/api/chat", json={"question": "Where is Prof. Aseo?"})
    assert "[STAFF] PROF. MARC FRITZ Y. ASEO" in client.captured["prompt"]


def test_services_directory_reports_half_hour_closing_time(client):
    _add_campus_directory()
    offices = client.get("/api/services").json()["offices"]
    assert {office["slug"]: office["close_hour"] for office in offices} == {
        "registrar": 17, "cashier": 16.5
    }


def test_mock_uses_the_selected_building_for_this_building_questions(client):
    body = client.post("/api/chat", json={"question": "Tell me about this building", "building_id": 1}).json()
    assert body["show_on_map"]["object_name"] == "building_it"
    misspelled = client.post("/api/chat", json={"question": "Tell me about this bulding", "building_id": 1})
    assert misspelled.json()["show_on_map"]["object_name"] == "building_it"


@pytest.mark.parametrize(
    ("query", "first"),
    [
        ("registrar", ("office", "Office of the Campus Registrar")),
        ("reg", ("office", "Office of the Campus Registrar")),       # still typing
        ("regstrar", ("office", "Office of the Campus Registrar")),  # misspelled
        ("kahera", ("office", "Cashier & Accounting Office")),       # Tagalog
        ("technology", ("building", "Technology Building")),
        ("biology lab", ("room", "BIOLOGY LABORATORY")),
        ("ipdo", ("directory_office", "IPDO")),
        ("aseo", ("staff", "PROF. MARC FRITZ Y. ASEO")),
        ("sample one", ("faculty", "Prof. Sample One")),
        ("tor", ("service", "Transcript of Records (TOR)")),
        ("clearance", ("guide", "How do I get a clearance?")),
    ],
)
def test_search_finds_every_kind_of_record(client, query, first):
    _add_campus_directory()
    results = client.get("/api/search", params={"q": query}).json()["results"]
    assert (results[0]["type"], results[0]["title"]) == first


def test_search_says_where_to_go_and_skips_partial_matches(client):
    _add_campus_directory()
    staff = client.get("/api/search", params={"q": "aseo"}).json()["results"]
    assert staff == [{
        "type": "staff", "title": "PROF. MARC FRITZ Y. ASEO",
        "detail": "IT Faculty Office · 1st Floor · IT Building",
        "object_name": "building_it", "directory_office_id": "itb-it-faculty", "slug": None,
    }]
    biology = client.get("/api/search", params={"q": "biology laboratory"}).json()["results"]
    assert [result["title"] for result in biology] == ["BIOLOGY LABORATORY"]


def test_search_searches_ignored_words_when_nothing_else_is_typed(client):
    results = client.get("/api/search", params={"q": "office"}).json()["results"]
    assert "Office of the Campus Registrar" in [result["title"] for result in results]


def test_search_lists_an_office_once(client):
    with TestSession() as db:
        db.add(BuildingDirectoryOffice(id="itb-registrar", building_id=1,
                                       name="Office of the Campus Registrar"))
        db.commit()
    results = client.get("/api/search", params={"q": "registrar"}).json()["results"]
    titles = [result["title"] for result in results]
    assert titles.count("Office of the Campus Registrar") == 1


def test_search_hides_placeholders_reports_nothing_and_keeps_queries_out_of_trends(client):
    _add_campus_directory()
    assert client.get("/api/search", params={"q": "ipdo coordinator"}).json()["results"][0][
        "type"] == "directory_office"
    assert client.get("/api/search", params={"q": "observatory"}).json() == {"results": []}
    assert client.get("/api/search", params={"q": "a"}).status_code == 422
    with TestSession() as db:
        assert db.scalars(select(SearchLog)).all() == []
