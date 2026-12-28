from typing import Literal

from pydantic import BaseModel, Field, field_validator


class ChatRequest(BaseModel):
    question: str = Field(
        ..., min_length=2, max_length=500, description="The student's question."
    )
    building_id: int | None = Field(
        default=None,
        ge=1,
        description="Optional: the building currently selected on the 3D map. "
        "Breaks ties in favour of that building.",
    )

    @field_validator("question")
    @classmethod
    def normalise_whitespace(cls, value: str) -> str:
        cleaned = " ".join(value.split())
        if len(cleaned) < 2:
            raise ValueError("question must contain at least 2 non-space characters")
        return cleaned


class SourceRef(BaseModel):
    type: Literal["building", "room", "directory_room", "directory_office", "staff", "faculty",
                  "office", "service", "guide"]
    id: int | str
    label: str


class ShowOnMap(BaseModel):
    building_id: int
    object_name: str
    name: str


class ChatResponse(BaseModel):
    answer: str
    sources: list[SourceRef] = []
    show_on_map: ShowOnMap | None = None
