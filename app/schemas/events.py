"""Pydantic response models for the campus events feed."""
from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class EventItem(BaseModel):
    id: str
    title: str
    category: Literal["event", "announcement"]
    starts_at: datetime
    ends_at: datetime | None = None
    venue_label: str
    building_id: int | None = None
    building_name: str | None = None
    building_mesh_name: str | None = None
    description: str | None = None
    organizer: str = "SASO"
    status: Literal["confirmed", "tentative"]
    source: Literal["local", "google_calendar", "ical"]
    all_day: bool = False


class EventsFeedResponse(BaseModel):
    source: Literal["local", "google_calendar", "ical"]
    calendar_status: Literal["tentative", "connected", "fallback"]
    status_label: str
    saso_confirmed: bool
    last_synced_at: datetime | None = None
    items: list[EventItem]
