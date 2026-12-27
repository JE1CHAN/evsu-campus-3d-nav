"""Pydantic response models for the office directory and service guides."""
from pydantic import BaseModel


class OfficeServiceItem(BaseModel):
    id: int
    title: str
    description: str | None = None
    requirements: list[str]
    processing_time: str | None = None
    fee_note: str | None = None


class CampusOfficeItem(BaseModel):
    id: int
    slug: str
    name: str
    category: str
    what_it_does: str
    hours_label: str
    open_hour: int
    close_hour: float
    open_days: list[int]
    room_or_floor: str
    building_id: int | None = None
    building_name: str | None = None
    building_mesh_name: str | None = None
    services: list[OfficeServiceItem]


class GuideStepItem(BaseModel):
    step: int
    office_slug: str
    office_name: str
    hours_label: str
    room_or_floor: str
    building_id: int | None = None
    building_name: str | None = None
    building_mesh_name: str | None = None
    title: str
    action: str
    bring: list[str]


class ServiceGuideItem(BaseModel):
    slug: str
    question_title: str
    summary: str
    steps: list[GuideStepItem]


class ServicesDirectoryResponse(BaseModel):
    offices: list[CampusOfficeItem]
    guides: list[ServiceGuideItem]
