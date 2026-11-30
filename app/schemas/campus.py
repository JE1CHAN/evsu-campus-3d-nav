"""Pydantic response models for building / FAQ endpoints."""
from pydantic import BaseModel, ConfigDict


class FacultyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)  # lets Pydantic read ORM objects

    id: int
    name: str
    department: str
    schedule: str | None = None


class RoomOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    room_number: str
    purpose: str | None = None
    faculty: list[FacultyOut] = []


class BuildingSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    spline_object_name: str | None = None


class BuildingDetail(BuildingSummary):
    description: str | None = None
    rooms: list[RoomOut] = []


class TrendingFAQOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    clustered_topic: str
    frequency_count: int
