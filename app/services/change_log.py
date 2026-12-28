"""Records who changed what on the admin page.

Every ORM change made while an admin is signed in is written to admin_change_log in the same
transaction, so a new admin endpoint is covered without extra code. Two things need `record()`:
changes outside the database (Google Calendar) and password changes, whose values are never stored.
"""
import json
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import event, inspect
from sqlalchemy.orm import Session

from app.models.entities import (
    AdminAccount,
    AdminChangeLog,
    Building,
    BuildingDirectoryOffice,
    BuildingDirectoryRoom,
    BuildingDirectoryStaff,
    CampusEvent,
    CampusOffice,
    OfficeService,
    ServiceGuide,
)

# model: (what staff call it, the column that names it, {column: label}). Other columns are not logged.
_TRACKED: dict[type, tuple[str, str, dict[str, str]]] = {
    CampusEvent: ("event", "title", {
        "title": "Title", "category": "Type", "starts_at": "Starts", "ends_at": "Ends",
        "building_id": "Building", "venue_label": "Place", "description": "Details",
        "organizer": "Organizer", "status": "Schedule status", "is_published": "Shown on the kiosk",
    }),
    CampusOffice: ("office hours", "name", {
        "hours_label": "Hours", "building_id": "Building", "room_or_floor": "Room or floor",
    }),
    OfficeService: ("service", "title", {
        "title": "Service name", "office_id": "Office", "description": "Description",
        "requirements_json": "Requirements", "processing_time": "Processing time", "fee_note": "Fee",
    }),
    ServiceGuide: ("guide", "question_title", {
        "question_title": "Title", "summary": "Summary", "steps_json": "Steps",
    }),
    Building: ("building", "name", {"name": "Name", "description": "Description"}),
    BuildingDirectoryRoom: ("room", "name", {
        "name": "Name", "building_id": "Building", "floor": "Floor", "sort_order": "Display order",
    }),
    BuildingDirectoryOffice: ("office", "name", {
        "name": "Name", "building_id": "Building", "floor": "Floor", "sort_order": "Display order",
    }),
    BuildingDirectoryStaff: ("staff member", "name", {
        "name": "Name", "office_id": "Office", "rank": "Rank", "position": "Position",
        "email": "Email", "avatar": "Photo", "specializations": "Specialization",
        "education": "Education", "sort_order": "Display order",
    }),
    AdminAccount: ("account", "username", {
        "username": "Username", "display_name": "Name", "role": "Role", "is_active": "Can sign in",
    }),
}
_ROLES = {"main_admin": "Main admin", "staff": "Staff"}


def _step_text(step: dict[str, Any]) -> str:
    text = f"{step.get('step')}. {step.get('title')} ({step.get('office_slug')}): {step.get('action')}"
    return f"{text} Bring: {', '.join(step['bring'])}" if step.get("bring") else text


def _text(session: Session, item: object, column: str, value: Any) -> str:
    if value is None:
        return ""
    if column in ("building_id", "office_id"):
        parent = inspect(type(item)).relationships[column.removesuffix("_id")].mapper.class_
        return getattr(session.get(parent, value), "name", str(value))
    if column.endswith("_json"):
        try:
            value = json.loads(value)
        except ValueError:
            return value
    if isinstance(value, bool):
        return "Yes" if value else "No"
    if isinstance(value, datetime):
        return value.strftime("%b %d, %Y %I:%M %p")
    if isinstance(value, list):
        return "\n".join(_step_text(v) if isinstance(v, dict) else str(v) for v in value)
    return _ROLES.get(value, value) if column == "role" else str(value)


def _changes(session: Session, item: object, columns: dict[str, str], action: str) -> list[dict[str, str]]:
    changes = []
    for column, label in columns.items():
        history = inspect(item).attrs[column].history
        current = getattr(item, column)
        if action == "Added":
            before, after = None, current
        elif action == "Deleted":
            before, after = current, None
        else:
            if not history.has_changes():
                continue
            before, after = (history.deleted or [None])[0], current
        old, new = _text(session, item, column, before), _text(session, item, column, after)
        if old != new:
            changes.append({"field": label, "from": old, "to": new})
    return changes


def record(session: Session, action: str, item_type: str, item_name: str,
           changes: list[dict[str, str]] | None = None) -> None:
    """Add an entry for the signed-in admin. The caller commits it together with the change."""
    admin = session.info["admin"]
    session.add(AdminChangeLog(
        created_at=datetime.now(timezone.utc).replace(tzinfo=None),
        username=admin.username,
        display_name=admin.display_name,
        action=action,
        item_type=item_type,
        item_name=item_name[:255],
        changes=changes or [],
    ))


@event.listens_for(Session, "before_flush")
def _log_changes(session: Session, *_: object) -> None:
    if "admin" not in session.info:  # the public kiosk and background jobs
        return
    for action, items in (
        ("Added", list(session.new)), ("Edited", list(session.dirty)), ("Deleted", list(session.deleted)),
    ):
        for item in items:
            if type(item) not in _TRACKED:
                continue
            item_type, name_column, columns = _TRACKED[type(item)]
            changes = _changes(session, item, columns, action)
            if changes:
                record(session, action, item_type, getattr(item, name_column), changes)
