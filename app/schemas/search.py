from typing import Literal

from pydantic import BaseModel


class SearchResult(BaseModel):
    type: Literal["building", "room", "directory_office", "staff", "faculty", "office", "service",
                  "guide"]
    title: str
    detail: str = ""
    object_name: str | None = None
    directory_office_id: str | None = None
    slug: str | None = None


class SearchResponse(BaseModel):
    results: list[SearchResult]
