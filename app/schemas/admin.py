"""Request and response models for the staff admin API."""
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

MAX_SORT_ORDER = 9999


def _clean(value: str | None) -> str | None:
    if value is None:
        return None
    return value.strip() or None


class LoginIn(BaseModel):
    password: str = Field(max_length=200)


class AdminPasswordResetRequestIn(BaseModel):
    email: str = Field(min_length=3, max_length=254)

    @field_validator("email")
    @classmethod
    def valid_email(cls, value: str) -> str:
        value = value.strip()
        if (
            value.count("@") != 1
            or any(character.isspace() for character in value)
            or "." not in value.rsplit("@", 1)[1]
        ):
            raise ValueError("Enter a valid email address.")
        return value


class AdminPasswordResetIn(AdminPasswordResetRequestIn):
    code: str = Field(pattern=r"^[0-9]{6}$")
    new_password: str = Field(min_length=8, max_length=128)
    confirm_password: str = Field(min_length=8, max_length=128)

    @model_validator(mode="after")
    def passwords_match(self) -> "AdminPasswordResetIn":
        if self.new_password != self.confirm_password:
            raise ValueError("The password confirmation does not match.")
        return self


class BuildingPatch(BaseModel):
    name: str | None = Field(None, max_length=120)
    description: str | None = Field(None, max_length=4000)

    @field_validator("name", "description")
    @classmethod
    def trim(cls, value: str | None) -> str | None:
        return _clean(value)


class BuildingAdminOut(BaseModel):
    id: int
    name: str
    spline_object_name: str | None
    description: str | None
    room_count: int


class DirectoryRoomIn(BaseModel):
    building_id: int
    name: str = Field(max_length=255)
    floor: str = Field(default="", max_length=60)
    sort_order: int = Field(default=0, ge=0, le=MAX_SORT_ORDER)

    @field_validator("name")
    @classmethod
    def need_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Enter a room name.")
        return value

    @field_validator("floor")
    @classmethod
    def trim_floor(cls, value: str) -> str:
        return value.strip()


class DirectoryRoomPatch(BaseModel):
    building_id: int | None = None
    name: str | None = Field(None, max_length=255)
    floor: str | None = Field(None, max_length=60)
    sort_order: int | None = Field(None, ge=0, le=MAX_SORT_ORDER)

    @field_validator("name")
    @classmethod
    def need_name(cls, value: str | None) -> str | None:
        if value is not None and not value.strip():
            raise ValueError("Enter a room name.")
        return value.strip() if value is not None else None

    @field_validator("floor")
    @classmethod
    def trim_floor(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None


class DirectoryRoomAdminOut(BaseModel):
    id: int
    building_id: int
    building_name: str
    name: str
    floor: str
    sort_order: int
    faculty: list[str] = []


class DirectoryStaffIn(BaseModel):
    name: str = Field(max_length=150)
    rank: str | None = Field(None, max_length=120)
    position: str | None = Field(None, max_length=200)
    email: str | None = Field(None, max_length=254)
    avatar: str | None = Field(None, max_length=500)
    specializations: list[str] = Field(default_factory=list, max_length=50)
    education: list[str] = Field(default_factory=list, max_length=50)
    sort_order: int = Field(default=0, ge=0, le=MAX_SORT_ORDER)

    @field_validator("name")
    @classmethod
    def need_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Enter a staff member's name.")
        return value

    @field_validator("rank", "position", "email", "avatar")
    @classmethod
    def trim_optional(cls, value: str | None) -> str | None:
        return _clean(value)

    @field_validator("specializations", "education")
    @classmethod
    def trim_profile_details(cls, values: list[str]) -> list[str]:
        return [value.strip() for value in values if value.strip()]


class DirectoryStaffPatch(BaseModel):
    name: str | None = Field(None, max_length=150)
    rank: str | None = Field(None, max_length=120)
    position: str | None = Field(None, max_length=200)
    email: str | None = Field(None, max_length=254)
    avatar: str | None = Field(None, max_length=500)
    specializations: list[str] | None = Field(None, max_length=50)
    education: list[str] | None = Field(None, max_length=50)
    sort_order: int | None = Field(None, ge=0, le=MAX_SORT_ORDER)

    @field_validator("name")
    @classmethod
    def need_name(cls, value: str | None) -> str | None:
        if value is not None and not value.strip():
            raise ValueError("Enter a staff member's name.")
        return value.strip() if value is not None else None

    @field_validator("rank", "position", "email", "avatar")
    @classmethod
    def trim_optional(cls, value: str | None) -> str | None:
        return _clean(value)

    @field_validator("specializations", "education")
    @classmethod
    def trim_profile_details(cls, values: list[str] | None) -> list[str] | None:
        if values is None:
            return None
        return [value.strip() for value in values if value.strip()]


class DirectoryStaffAdminOut(BaseModel):
    id: int
    name: str
    rank: str | None
    position: str | None
    email: str | None
    avatar: str | None
    specializations: list[str]
    education: list[str]
    sort_order: int


class DirectoryOfficeIn(BaseModel):
    building_id: int
    name: str = Field(max_length=200)
    floor: str = Field(default="", max_length=60)
    sort_order: int = Field(default=0, ge=0, le=MAX_SORT_ORDER)

    @field_validator("name")
    @classmethod
    def need_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Enter an office name.")
        return value

    @field_validator("floor")
    @classmethod
    def trim_floor(cls, value: str) -> str:
        return value.strip()


class DirectoryOfficePatch(BaseModel):
    building_id: int | None = None
    name: str | None = Field(None, max_length=200)
    floor: str | None = Field(None, max_length=60)
    sort_order: int | None = Field(None, ge=0, le=MAX_SORT_ORDER)

    @field_validator("name")
    @classmethod
    def need_name(cls, value: str | None) -> str | None:
        if value is not None and not value.strip():
            raise ValueError("Enter an office name.")
        return value.strip() if value is not None else None

    @field_validator("floor")
    @classmethod
    def trim_floor(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None


class DirectoryOfficeAdminOut(BaseModel):
    id: str
    building_id: int
    building_name: str
    name: str
    floor: str
    sort_order: int
    staff: list[DirectoryStaffAdminOut]


class EventIn(BaseModel):
    title: str = Field(max_length=200)
    category: Literal["event", "announcement"] = "event"
    description: str | None = Field(None, max_length=4000)
    location_text: str | None = Field(None, max_length=160)
    starts_at: datetime
    ends_at: datetime | None = None
    building_id: int | None = None
    organizer: str = Field(default="SASO", max_length=120)
    status: Literal["confirmed", "tentative"] = "tentative"
    is_published: bool = True

    @field_validator("title")
    @classmethod
    def need_title(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Enter a title.")
        return value

    @field_validator("description", "location_text", "organizer")
    @classmethod
    def trim_optional(cls, value: str | None) -> str | None:
        return _clean(value)

    @model_validator(mode="after")
    def validate_order(self) -> "EventIn":
        if self.ends_at and self.ends_at < self.starts_at:
            raise ValueError("The end time is before the start.")
        if not self.organizer:
            self.organizer = "SASO"
        return self


class EventAdminOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    category: Literal["event", "announcement"]
    description: str | None
    location_text: str
    starts_at: datetime
    ends_at: datetime | None
    building_id: int | None
    building_name: str | None = None
    organizer: str
    status: Literal["confirmed", "tentative"]
    is_published: bool


class ServiceAdminIn(BaseModel):
    title: str = Field(max_length=160)
    description: str | None = Field(None, max_length=4000)
    requirements: list[str] = Field(default_factory=list, max_length=50)
    processing_time: str | None = Field(None, max_length=80)
    fee_note: str | None = Field(None, max_length=120)

    @field_validator("title")
    @classmethod
    def need_title(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Enter a service name.")
        return value

    @field_validator("description", "processing_time", "fee_note")
    @classmethod
    def trim_optional(cls, value: str | None) -> str | None:
        return _clean(value)

    @field_validator("requirements")
    @classmethod
    def clean_requirements(cls, values: list[str]) -> list[str]:
        values = [value.strip() for value in values]
        if any(not value for value in values):
            raise ValueError("Remove blank requirements.")
        if any(len(value) > 500 for value in values):
            raise ValueError("Each requirement must be 500 characters or fewer.")
        return values


class ServiceAdminOut(BaseModel):
    id: int
    office_id: int
    title: str
    description: str | None
    requirements: list[str]
    processing_time: str | None
    fee_note: str | None


class ServiceOfficeAdminOut(BaseModel):
    id: int
    name: str
    services: list[ServiceAdminOut]
