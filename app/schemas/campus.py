"""Pydantic response models for building / FAQ endpoints."""
from pydantic import BaseModel, ConfigDict, Field, field_validator


class FacultyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)  # lets Pydantic read ORM objects

    id: int
    name: str
    department: str
    schedule: str | None = None


class BuildingSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    spline_object_name: str | None = None


class BuildingDirectoryRoomOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    name: str
    floor: str
    faculty: list[FacultyOut] = []


class BuildingDirectoryStaffOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    rank: str | None = None
    position: str | None = None
    email: str | None = None
    avatar: str | None = None
    specializations: list[str] = Field(default_factory=list)
    education: list[str] = Field(default_factory=list)

    @field_validator("specializations", "education", mode="before")
    @classmethod
    def empty_missing_details(cls, value: list[str] | None) -> list[str]:
        return [] if value is None else value


class BuildingDirectoryOfficeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    floor: str
    staff: list[BuildingDirectoryStaffOut] = []


class OfficeListItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    floor: str
    building: BuildingSummary


class BuildingDetail(BuildingSummary):
    description: str | None = None
    directory_rooms: list[BuildingDirectoryRoomOut] = []
    directory_offices: list[BuildingDirectoryOfficeOut] = []


class TrendingFAQOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    clustered_topic: str
    frequency_count: int
