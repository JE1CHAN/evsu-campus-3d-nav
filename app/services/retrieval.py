"""The "R" in RAG: find database records relevant to the student's question.

This is deliberately simple keyword retrieval (SQL LIKE) so the whole flow is easy to
understand and demo. Upgrade path once it works:
    1. MySQL FULLTEXT indexes + MATCH ... AGAINST   (better ranking, still just SQL)
    2. Embeddings + a vector store                   (handles synonyms / Tagalog / Waray)
"""
import re
from dataclasses import dataclass, field

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, contains_eager

from app.models.entities import Building, Faculty, Room
from app.schemas.chat import SourceRef

# Words that carry no search value. Includes a few Tagalog/Waray/Cebuano question words,
# and "building"/"room" because nearly every record contains them (they'd match everything).
STOPWORDS = {
    "the", "a", "an", "is", "are", "was", "of", "in", "on", "at", "to", "for", "and", "or",
    "where", "what", "when", "who", "which", "how", "can", "does", "do", "i", "me", "my",
    "find", "located", "location", "there", "this", "that", "with", "from", "please",
    "building", "room", "office",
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
    rooms: list[Room] = field(default_factory=list)
    faculty: list[Faculty] = field(default_factory=list)

    @property
    def is_empty(self) -> bool:
        return not (self.buildings or self.rooms or self.faculty)

    def to_prompt_text(self) -> str:
        """Flatten the records into plain text lines the LLM can read."""
        if self.is_empty:
            return "NO MATCHING RECORDS FOUND."
        lines: list[str] = []
        for b in self.buildings:
            lines.append(f"[BUILDING] {b.name}: {b.description or 'no description'}")
        for r in self.rooms:
            lines.append(
                f"[ROOM] {r.building.name}, Room {r.room_number}: {r.purpose or 'purpose not listed'}"
            )
        for f in self.faculty:
            office = (
                f"{f.room.building.name}, Room {f.room.room_number}" if f.room else "office not listed"
            )
            lines.append(
                f"[FACULTY] {f.name} ({f.department}) | office: {office} | "
                f"schedule: {f.schedule or 'not listed'}"
            )
        return "\n".join(lines)

    def to_sources(self) -> list[SourceRef]:
        sources = [SourceRef(type="building", id=b.id, label=b.name) for b in self.buildings]
        sources += [
            SourceRef(type="room", id=r.id, label=f"{r.building.name} {r.room_number}")
            for r in self.rooms
        ]
        sources += [SourceRef(type="faculty", id=f.id, label=f.name) for f in self.faculty]
        return sources


def _matches_any(columns, keywords: list[str]):
    """(col1 LIKE %kw1% OR col2 LIKE %kw1% OR col1 LIKE %kw2% ...).
    Keywords are letters/digits only (see extract_keywords), so no LIKE wildcards can sneak in;
    values are also bound as parameters by SQLAlchemy, so this is not injectable."""
    return or_(*[col.ilike(f"%{kw}%") for kw in keywords for col in columns])


def retrieve_context(
    db: Session, question: str, building_id: int | None = None, limit: int = 8
) -> RetrievedContext:
    ctx = RetrievedContext()

    # If the student clicked a building on the 3D map, always include it as context.
    if building_id is not None:
        selected = db.get(Building, building_id)
        if selected:
            ctx.buildings.append(selected)

    keywords = extract_keywords(question)
    if not keywords:
        return ctx

    # --- buildings ---
    building_stmt = (
        select(Building)
        .where(_matches_any([Building.name, Building.description], keywords))
        .limit(3)
    )
    known_ids = {b.id for b in ctx.buildings}
    ctx.buildings += [b for b in db.scalars(building_stmt) if b.id not in known_ids]

    # --- rooms (joined to their building so we can print "IT Building, Room 101") ---
    room_stmt = (
        select(Room)
        .join(Room.building)
        .options(contains_eager(Room.building))
        .where(_matches_any([Room.room_number, Room.purpose, Building.name], keywords))
        .limit(limit)
    )
    if building_id is not None:
        room_stmt = room_stmt.where(Room.building_id == building_id)
    ctx.rooms = list(db.scalars(room_stmt))

    # --- faculty (outer joins: a faculty member may have no room yet) ---
    faculty_stmt = (
        select(Faculty)
        .outerjoin(Faculty.room)
        .outerjoin(Room.building)
        .options(contains_eager(Faculty.room).contains_eager(Room.building))
        .where(_matches_any([Faculty.name, Faculty.department], keywords))
        .limit(limit)
    )
    if building_id is not None:
        faculty_stmt = faculty_stmt.where(Room.building_id == building_id)
    ctx.faculty = list(db.scalars(faculty_stmt))

    return ctx
