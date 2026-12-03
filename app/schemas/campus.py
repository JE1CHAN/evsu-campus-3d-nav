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


class BuildingDirectoryRoomOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    name: str
    floor: str


class BuildingDirectoryStaffOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    name: str
    rank: str | None = None
    position: str | None = None
    email: str | None = None
    avatar: str | None = None


class BuildingDirectoryOfficeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    floor: str
    staff: list[BuildingDirectoryStaffOut] = []


class BuildingDetail(BuildingSummary):
    description: str | None = None
    rooms: list[RoomOut] = []
    directory_rooms: list[BuildingDirectoryRoomOut] = []
    directory_offices: list[BuildingDirectoryOfficeOut] = []


class TrendingFAQOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    clustered_topic: str
    frequency_count: int
