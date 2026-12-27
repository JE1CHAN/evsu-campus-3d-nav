"""Mock (rule-based) chat provider: answers from the database with no AI and no API key.

Used while CHAT_PROVIDER=mock. It only states facts stored in MySQL. If the database has
nothing relevant, it says so and the browser shows the suggestion chips again.
"""
import json
from dataclasses import dataclass

from app.models.entities import (
    Building,
    BuildingDirectoryOffice,
    BuildingDirectoryRoom,
    BuildingDirectoryStaff,
    CampusOffice,
    Faculty,
    OfficeService,
    ServiceGuide,
)
from app.services.retrieval import Record, RetrievedContext

FALLBACK = (
    "I'm not sure about that yet. I can help you find buildings, rooms and offices on campus. "
    "Try one of the suggestions below, or ask for a building by name."
)


@dataclass
class MockReply:
    text: str
    matched: bool                      # False = nothing found, show the fallback chips


def _requirements_text(service: OfficeService) -> str:
    try:
        return ", ".join(json.loads(service.requirements_json)) or "none listed"
    except (TypeError, ValueError):
        return "not listed"


def _place(building: Building, floor: str) -> str:
    return f"{building.name}, {floor}" if floor else building.name


def _describe(record: Record) -> str:
    match record:
        case Building():
            description = f" {record.description}" if record.description else ""
            return f"I found the {record.name}.{description} Tap Show on map and I'll point it out."
        case CampusOffice():
            building = f", {record.building.name}" if record.building else ""
            return (
                f"{record.name} is located at {record.room_or_floor}{building}. "
                f"Hours: {record.hours_label}. {record.what_it_does}"
            )
        case ServiceGuide():
            return (
                f"{record.question_title} {record.summary} "
                "The service guide lists the ordered stops and documents."
            )
        case OfficeService():
            building = f", {record.office.building.name}" if record.office.building else ""
            return (
                f"{record.title} at {record.office.name} ({record.office.room_or_floor}{building}): "
                f"{record.description or 'Description not listed.'} "
                f"Requirements: {_requirements_text(record)}. "
                f"Hours: {record.office.hours_label}."
            )
        case BuildingDirectoryRoom() | BuildingDirectoryOffice():
            return f"{record.name} is in the {_place(record.building, record.floor)}."
        case BuildingDirectoryStaff():
            role = ", ".join(part for part in (record.rank, record.position) if part)
            office = record.office
            return (
                f"{record.name}{f' ({role})' if role else ''} is at the {office.name} in the "
                f"{_place(office.building, office.floor)}."
            )
        case Faculty():
            if not record.room:
                return f"{record.name} ({record.department}) is listed, but no office is recorded yet."
            schedule = f" Schedule: {record.schedule}." if record.schedule else ""
            return (
                f"{record.name} ({record.department}) is in the "
                f"{record.room.building.name}, {record.room.name}.{schedule}"
            )


def mock_answer(ctx: RetrievedContext) -> MockReply:
    """Describe the record that retrieval ranked first."""
    if ctx.best is None:
        return MockReply(FALLBACK, False)
    return MockReply(_describe(ctx.best), True)
