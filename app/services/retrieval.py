"""The "R" in RAG: find database records relevant to the student's question.

This is deliberately simple keyword retrieval (SQL LIKE) so the whole flow is easy to
understand and demo. Upgrade path once it works:
    1. MySQL FULLTEXT indexes + MATCH ... AGAINST   (better ranking, still just SQL)
    2. Embeddings + a vector store                   (handles synonyms / Tagalog / Waray)
"""
import re
from dataclasses import dataclass, field

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, contains_eager, joinedload

from app.models.entities import (
    Building,
    BuildingDirectoryRoom,
    CampusOffice,
    Faculty,
    ServiceGuide,
)
from app.schemas.chat import ShowOnMap, SourceRef

# Words that carry no search value. Includes a few Tagalog/Waray/Cebuano question words,
# and "building"/"room" because nearly every record contains them (they'd match everything).
STOPWORDS = {
    "the", "a", "an", "is", "are", "was", "of", "in", "on", "at", "to", "for", "and", "or",
    "where", "what", "when", "who", "which", "how", "can", "does", "do", "i", "me", "my",
    "find", "located", "location", "there", "this", "that", "with", "from", "please",
    "building", "room", "rooms", "office",
    "tell", "about", "show", "take", "go", "get", "here",
    "ano", "saan", "nasaan", "asa", "diin", "ngain", "ang", "ng", "sa", "ba", "po", "an", "hin",
}


def extract_keywords(question: str, max_keywords: int = 6) -> list[str]:
    """'Where is the IT Building?' -> ['it']   (only letters/digits survive)."""
    words = re.findall(r"[a-z0-9]+", question.lower())
    keywords: list[str] = []
    for word in words:
        if word in STOPWORDS or word in keywords:
            continue
        keywords.append(word)  # short words like "it" or "cs" are kept: they're department codes
    return keywords[:max_keywords]


@dataclass
class RetrievedContext:
    """Everything we found in MySQL for one question."""

    buildings: list[Building] = field(default_factory=list)
    rooms: list[BuildingDirectoryRoom] = field(default_factory=list)
    faculty: list[Faculty] = field(default_factory=list)
    offices: list[CampusOffice] = field(default_factory=list)
    guides: list[ServiceGuide] = field(default_factory=list)
    question: str = ""
    # The one building this question is mostly about (used for "Show on map"), or None.
    focus_building: Building | None = None
    # True when the question named that building (whole word), e.g. "Find the IT Building".
    name_matched: bool = False

    def show_on_map(self) -> ShowOnMap | None:
        b = self.focus_building
        if b is None or not b.spline_object_name:
            return None
        return ShowOnMap(building_id=b.id, object_name=b.spline_object_name, name=b.name)

    @property
    def is_empty(self) -> bool:
        return not (
            self.buildings
            or self.rooms
            or self.faculty
            or self.offices
            or self.guides
        )

    def to_prompt_text(self) -> str:
        """Flatten the records into plain text lines the LLM can read."""
        if self.is_empty:
            return "NO MATCHING RECORDS FOUND."
        lines: list[str] = []
        for b in self.buildings:
            lines.append(f"[BUILDING] {b.name}: {b.description or 'no description'}")
        for room in self.rooms:
            floor = f" | floor: {room.floor}" if room.floor else ""
            lines.append(
                f"[BUILDING DIRECTORY ROOM] {room.building.name} | {room.name}{floor}"
            )
        for f in self.faculty:
            office = (
                f"{f.room.building.name}, {f.room.name}" if f.room else "office not listed"
            )
            lines.append(
                f"[FACULTY] {f.name} ({f.department}) | office: {office} | "
                f"schedule: {f.schedule or 'not listed'}"
            )
        for office in self.offices:
            location = (
                f"{office.building.name}, {office.room_or_floor}"
                if office.building
                else office.room_or_floor
            )
            lines.append(
                f"[CAMPUS OFFICE] {office.name} ({office.category}) | "
                f"does: {office.what_it_does} | hours: {office.hours_label} | "
                f"location: {location}"
            )
            for service in office.services:
                lines.append(
                    f"[OFFICE SERVICE] {office.name} — {service.title} | "
                    f"description: {service.description or 'not listed'} | "
                    f"requirements: {service.requirements_json} | "
                    f"processing: {service.processing_time or 'not listed'} | "
                    f"fee: {service.fee_note or 'not listed'}"
                )
        for guide in self.guides:
            lines.append(
                f"[SERVICE GUIDE] {guide.question_title} | {guide.summary} | "
                f"ordered steps: {guide.steps_json}"
            )
        return "\n".join(lines)

    def to_sources(self) -> list[SourceRef]:
        sources = [SourceRef(type="building", id=b.id, label=b.name) for b in self.buildings]
        sources += [
            SourceRef(
                type="directory_room",
                id=room.id,
                label=f"{room.building.name} — {room.name}",
            )
            for room in self.rooms
        ]
        sources += [SourceRef(type="faculty", id=f.id, label=f.name) for f in self.faculty]
        sources += [
            SourceRef(type="office", id=office.id, label=office.name)
            for office in self.offices
        ]
        sources += [
            SourceRef(type="service", id=service.id, label=service.title)
            for office in self.offices
            for service in office.services
        ]
        sources += [
            SourceRef(type="guide", id=guide.id, label=guide.question_title)
            for guide in self.guides
        ]
        return sources


def _name_score(building: Building, keywords: list[str]) -> int:
    """How many keywords are whole words of the building's name ('IT Building' + 'it' -> 1)."""
    tokens = set(re.findall(r"[a-z0-9]+", building.name.lower()))
    return sum(1 for kw in keywords if kw in tokens)


def _matches_any(columns, keywords: list[str]):
    """(col1 LIKE %kw1% OR col2 LIKE %kw1% OR col1 LIKE %kw2% ...).
    Keywords are letters/digits only (see extract_keywords), so no LIKE wildcards can sneak in;
    values are also bound as parameters by SQLAlchemy, so this is not injectable."""
    return or_(*[col.ilike(f"%{kw}%") for kw in keywords for col in columns])


def retrieve_context(
    db: Session, question: str, building_id: int | None = None, limit: int = 8
) -> RetrievedContext:
    ctx = RetrievedContext(question=question)

    # If the student clicked a building on the 3D map, always include it as context.
    if building_id is not None:
        selected = db.get(Building, building_id)
        if selected:
            ctx.buildings.append(selected)

    keywords = extract_keywords(question)
    if not keywords:
        # "Tell me about this building": nothing to search for, so the selected building is the focus.
        ctx.focus_building = ctx.buildings[0] if ctx.buildings else None
        if building_id is not None:
            ctx.rooms = list(
                db.scalars(
                    select(BuildingDirectoryRoom)
                    .options(joinedload(BuildingDirectoryRoom.building))
                    .where(BuildingDirectoryRoom.building_id == building_id)
                    .order_by(
                        BuildingDirectoryRoom.sort_order,
                        BuildingDirectoryRoom.name,
                    )
                    .limit(limit)
                )
            )
        return ctx

    # --- buildings ---
    building_stmt = (
        select(Building)
        .where(_matches_any([Building.name, Building.description], keywords))
        .limit(20)
    )
    # Best name match first, so "Where is the IT Building?" ranks the IT Building above
    # buildings that merely mention "it" somewhere in their description.
    keyword_buildings = sorted(db.scalars(building_stmt), key=lambda b: -_name_score(b, keywords))
    known_ids = {b.id for b in ctx.buildings}
    ctx.buildings += [b for b in keyword_buildings[:3] if b.id not in known_ids]

    # --- room directory (the canonical campus room list) ---
    room_stmt = (
        select(BuildingDirectoryRoom)
        .join(BuildingDirectoryRoom.building)
        .options(contains_eager(BuildingDirectoryRoom.building))
        .where(
            _matches_any(
                [BuildingDirectoryRoom.name, BuildingDirectoryRoom.floor, Building.name],
                keywords,
            )
        )
        .order_by(BuildingDirectoryRoom.sort_order, BuildingDirectoryRoom.name)
    )
    if building_id is not None:
        room_stmt = room_stmt.where(
            BuildingDirectoryRoom.building_id == building_id
        )
    room_matches = list(db.scalars(room_stmt))
    ctx.rooms = sorted(
        room_matches,
        key=lambda room: (
            -sum(keyword in room.name.casefold() for keyword in keywords),
            room.sort_order,
            room.name.casefold(),
        ),
    )[:limit]

    # --- faculty (outer joins: a faculty member may have no room yet) ---
    faculty_stmt = (
        select(Faculty)
        .outerjoin(Faculty.room)
        .outerjoin(BuildingDirectoryRoom.building)
        .options(
            contains_eager(Faculty.room).contains_eager(
                BuildingDirectoryRoom.building
            )
        )
        .where(_matches_any([Faculty.name, Faculty.department], keywords))
        .limit(limit)
    )
    if building_id is not None:
        faculty_stmt = faculty_stmt.where(
            BuildingDirectoryRoom.building_id == building_id
        )
    ctx.faculty = list(db.scalars(faculty_stmt))

    # --- offices and service guides ---
    all_offices = db.scalars(
        select(CampusOffice)
        .options(joinedload(CampusOffice.building), joinedload(CampusOffice.services))
        .order_by(CampusOffice.sort_order.asc(), CampusOffice.name.asc())
    ).unique().all()
    all_guides = db.scalars(select(ServiceGuide).order_by(ServiceGuide.id.asc())).all()
    matched_guides = [
        guide
        for guide in all_guides
        if any(
            keyword in text.casefold()
            for text in (guide.question_title, guide.summary, guide.steps_json)
            for keyword in keywords
        )
    ]
    guide_office_slugs = {
        office.slug
        for office in all_offices
        if any(
            re.search(
                rf'"office_slug"\s*:\s*"{re.escape(office.slug)}"',
                guide.steps_json,
            )
            for guide in matched_guides
        )
    }

    ctx.guides = matched_guides
    for office in all_offices:
        searchable = (
            office.slug,
            office.name,
            office.category,
            office.what_it_does,
            office.hours_label,
            office.room_or_floor,
            office.building.name if office.building else "",
            *(service.title for service in office.services),
            *(service.description or "" for service in office.services),
            *(service.requirements_json for service in office.services),
        )
        if (
            office.slug in guide_office_slugs
            or (building_id is not None and office.building_id == building_id)
            or any(keyword in text.casefold() for text in searchable for keyword in keywords)
        ):
            ctx.offices.append(office)

    matching_office = next(
        (
            office
            for office in ctx.offices
            if office.building
            and any(
                keyword in office.name.casefold() or keyword in office.slug.casefold()
                for keyword in keywords
            )
        ),
        None,
    )

    # --- which building should "Show on map" point at? ---
    best = keyword_buildings[0] if keyword_buildings else None
    if best and _name_score(best, keywords) > 0:
        ctx.focus_building, ctx.name_matched = best, True
    elif ctx.rooms:
        ctx.focus_building = ctx.rooms[0].building
    elif any(f.room for f in ctx.faculty):
        ctx.focus_building = next(f.room.building for f in ctx.faculty if f.room)
    elif matching_office:
        ctx.focus_building = matching_office.building
    elif ctx.guides:
        first_step = re.search(
            r'"office_slug"\s*:\s*"([^"]+)"',
            ctx.guides[0].steps_json,
        )
        first_office = (
            next(
                (office for office in ctx.offices if office.slug == first_step.group(1)),
                None,
            )
            if first_step
            else None
        )
        ctx.focus_building = first_office.building if first_office else None
    elif ctx.offices:
        ctx.focus_building = next(
            (
                office.building
                for office in ctx.offices
                if office.building
                and any(keyword in office.name.casefold() for keyword in keywords)
            ),
            ctx.offices[0].building,
        )
    elif best:
        ctx.focus_building = best  # only a partial text match, still the closest guess

    return ctx
