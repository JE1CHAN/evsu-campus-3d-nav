"""Office directory and multi-office service guide endpoints."""
import json
import logging
from typing import NoReturn

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models.entities import CampusOffice, ServiceGuide
from app.schemas.services import (
    CampusOfficeItem,
    GuideStepItem,
    OfficeServiceItem,
    ServiceGuideItem,
    ServicesDirectoryResponse,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/services", tags=["services"])


def _invalid_stored_data(record: str, field: str) -> NoReturn:
    logger.error("Invalid stored service-directory data: %s.%s", record, field)
    raise HTTPException(
        status_code=500,
        detail="Stored campus services data is invalid. Please contact an administrator.",
    )


def _parse_requirements(raw: str, service_id: int) -> list[str]:
    try:
        parsed = json.loads(raw)
    except (TypeError, json.JSONDecodeError):
        _invalid_stored_data(f"office_service:{service_id}", "requirements_json")
    if not isinstance(parsed, list) or not all(isinstance(item, str) for item in parsed):
        _invalid_stored_data(f"office_service:{service_id}", "requirements_json")
    return parsed


def _parse_open_days(raw: str, office_id: int) -> list[int]:
    tokens = raw.split(",")
    if not tokens or any(not token.strip().isdigit() for token in tokens):
        _invalid_stored_data(f"office:{office_id}", "open_days")
    days = [int(token.strip()) for token in tokens]
    if any(day < 1 or day > 7 for day in days) or len(days) != len(set(days)):
        _invalid_stored_data(f"office:{office_id}", "open_days")
    return days


def _serialize_office(office: CampusOffice) -> CampusOfficeItem:
    building = office.building
    return CampusOfficeItem(
        id=office.id,
        slug=office.slug,
        name=office.name,
        category=office.category,
        what_it_does=office.what_it_does,
        hours_label=office.hours_label,
        open_hour=office.open_hour,
        close_hour=office.close_hour,
        open_days=_parse_open_days(office.open_days, office.id),
        room_or_floor=office.room_or_floor,
        building_id=office.building_id,
        building_name=building.name if building else None,
        building_mesh_name=building.spline_object_name if building else None,
        services=[
            OfficeServiceItem(
                id=service.id,
                title=service.title,
                description=service.description,
                requirements=_parse_requirements(service.requirements_json, service.id),
                processing_time=service.processing_time,
                fee_note=service.fee_note,
            )
            for service in office.services
        ],
    )


def _serialize_guide(
    guide: ServiceGuide, office_map: dict[str, CampusOffice]
) -> ServiceGuideItem:
    try:
        raw_steps = json.loads(guide.steps_json)
    except (TypeError, json.JSONDecodeError):
        _invalid_stored_data(f"service_guide:{guide.id}", "steps_json")
    if not isinstance(raw_steps, list):
        _invalid_stored_data(f"service_guide:{guide.id}", "steps_json")

    steps: list[GuideStepItem] = []
    for raw_step in raw_steps:
        if not isinstance(raw_step, dict):
            _invalid_stored_data(f"service_guide:{guide.id}", "steps_json")
        office_slug = raw_step.get("office_slug")
        office = office_map.get(office_slug) if isinstance(office_slug, str) else None
        if office is None:
            _invalid_stored_data(f"service_guide:{guide.id}", "office_slug")
        bring = raw_step.get("bring")
        if not isinstance(bring, list) or not all(isinstance(item, str) for item in bring):
            _invalid_stored_data(f"service_guide:{guide.id}", "bring")
        step_number = raw_step.get("step")
        title = raw_step.get("title")
        action = raw_step.get("action")
        if (
            isinstance(step_number, bool)
            or not isinstance(step_number, int)
            or step_number < 1
            or not isinstance(title, str)
            or not isinstance(action, str)
        ):
            _invalid_stored_data(f"service_guide:{guide.id}", "steps_json")

        building = office.building
        steps.append(
            GuideStepItem(
                step=step_number,
                office_slug=office.slug,
                office_name=office.name,
                hours_label=office.hours_label,
                room_or_floor=office.room_or_floor,
                building_id=office.building_id,
                building_name=building.name if building else None,
                building_mesh_name=building.spline_object_name if building else None,
                title=title,
                action=action,
                bring=bring,
            )
        )

    return ServiceGuideItem(
        slug=guide.slug,
        question_title=guide.question_title,
        summary=guide.summary,
        steps=steps,
    )


def _directory_query():
    return (
        select(CampusOffice)
        .options(joinedload(CampusOffice.building), joinedload(CampusOffice.services))
        .order_by(CampusOffice.sort_order.asc(), CampusOffice.name.asc())
    )


@router.get("", response_model=ServicesDirectoryResponse)
def list_services(
    category: str | None = Query(default=None, max_length=32),
    q: str | None = Query(default=None, max_length=200),
    db: Session = Depends(get_db),
) -> ServicesDirectoryResponse:
    offices = db.scalars(_directory_query()).unique().all()
    office_map = {office.slug: office for office in offices}

    filtered = offices
    if category and category != "all":
        filtered = [office for office in filtered if office.category == category]

    needle = q.strip().casefold() if q else ""
    if needle:
        filtered = [
            office
            for office in filtered
            if needle in office.name.casefold()
            or needle in office.slug.casefold()
            or needle in office.category.casefold()
            or needle in office.what_it_does.casefold()
            or needle in office.hours_label.casefold()
            or needle in office.room_or_floor.casefold()
            or needle in (office.building.name.casefold() if office.building else "")
            or any(
                needle in service.title.casefold()
                or needle in (service.description or "").casefold()
                or needle in service.requirements_json.casefold()
                for service in office.services
            )
        ]

    guides = db.scalars(select(ServiceGuide).order_by(ServiceGuide.id.asc())).all()
    return ServicesDirectoryResponse(
        offices=[_serialize_office(office) for office in filtered],
        guides=[_serialize_guide(guide, office_map) for guide in guides],
    )


@router.get("/guides/{slug}", response_model=ServiceGuideItem)
def get_service_guide(slug: str, db: Session = Depends(get_db)) -> ServiceGuideItem:
    guide = db.scalars(select(ServiceGuide).where(ServiceGuide.slug == slug)).first()
    if guide is None:
        raise HTTPException(status_code=404, detail="Service guide not found")

    offices = db.scalars(_directory_query()).unique().all()
    office_map = {office.slug: office for office in offices}
    return _serialize_guide(guide, office_map)
