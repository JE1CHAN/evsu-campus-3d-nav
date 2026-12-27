"""Pydantic models for GET /api/search."""
from typing import Literal

from pydantic import BaseModel


class SearchResult(BaseModel):
    type: Literal["building", "room", "directory_office", "staff", "faculty", "office", "service",
                  "guide"]
    title: str
    detail: str = ""                 # where it is, or whose service it is
    object_name: str | None = None   # the building's 3D object name, when it is on the map
    directory_office_id: str | None = None  # which office to open in the building panel
    slug: str | None = None          # the office or guide to open in the Services panel


class SearchResponse(BaseModel):
    results: list[SearchResult]
