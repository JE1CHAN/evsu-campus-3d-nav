"""GET /api/events — local or SASO calendar-backed bulletin entries."""
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.events import EventsFeedResponse
from app.services.events_provider import get_campus_events

router = APIRouter(prefix="/events", tags=["events"])


@router.get("", response_model=EventsFeedResponse)
async def list_events(
    category: Literal["event", "announcement"] | None = Query(None),
    db: Session = Depends(get_db),
) -> EventsFeedResponse:
    return await get_campus_events(db, category)
