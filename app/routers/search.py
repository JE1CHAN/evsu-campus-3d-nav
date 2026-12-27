"""GET /api/search?q= — the search bar: buildings, rooms, offices, staff, services and guides.

Uses the same matching as AGILA (local languages, misspellings), without the AI. Queries are not
logged, because half-typed words would end up in the trending questions.
"""
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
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
from app.schemas.search import SearchResponse, SearchResult
from app.services.retrieval import Record, search_records

router = APIRouter(prefix="/search", tags=["search"])


def _join(*parts: str | None) -> str:
    return " · ".join(part for part in parts if part)


def _result(record: Record) -> SearchResult:
    match record:
        case Building():
            return SearchResult(
                type="building", title=record.name, object_name=record.spline_object_name
            )
        case BuildingDirectoryRoom():
            return SearchResult(
                type="room",
                title=record.name,
                detail=_join(record.floor, record.building.name),
                object_name=record.building.spline_object_name,
            )
        case BuildingDirectoryOffice():
            return SearchResult(
                type="directory_office",
                title=record.name,
                detail=_join(record.floor, record.building.name),
                object_name=record.building.spline_object_name,
                directory_office_id=record.id,
            )
        case BuildingDirectoryStaff():
            office = record.office
            return SearchResult(
                type="staff",
                title=record.name,
                detail=_join(office.name, office.floor, office.building.name),
                object_name=office.building.spline_object_name,
                directory_office_id=office.id,
            )
        case Faculty():
            room = record.room
            return SearchResult(
                type="faculty",
                title=record.name,
                detail=_join(room.name, room.building.name) if room else record.department,
                object_name=room.building.spline_object_name if room else None,
            )
        case CampusOffice():
            building = record.building.name if record.building else None
            return SearchResult(
                type="office",
                title=record.name,
                detail=_join(record.room_or_floor, building),
                object_name=record.building.spline_object_name if record.building else None,
                slug=record.slug,
            )
        case OfficeService():
            return SearchResult(
                type="service",
                title=record.title,
                detail=record.office.name,
                object_name=(
                    record.office.building.spline_object_name if record.office.building else None
                ),
                slug=record.office.slug,
            )
        case ServiceGuide():
            return SearchResult(type="guide", title=record.question_title, slug=record.slug)


@router.get("", response_model=SearchResponse)
def search(
    q: str = Query(min_length=2, max_length=100), db: Session = Depends(get_db)
) -> SearchResponse:
    results = [_result(record) for record in search_records(db, q)]
    # The Registrar is both a Services office and an office in its building's panel: show it once,
    # as the Services one, which also has hours and requirements.
    offices = {result.title for result in results if result.type == "office"}
    return SearchResponse(
        results=[r for r in results if r.type != "directory_office" or r.title not in offices]
    )
