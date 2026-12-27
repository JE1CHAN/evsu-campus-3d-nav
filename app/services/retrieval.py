"""The "R" in RAG: find database records relevant to the student's question.

This is deliberately simple keyword retrieval so the whole flow is easy to understand and
demo: read the campus records, count how many of the question's words each one contains, and
rank them. The best record decides both the mock answer and the "Show on map" building.
Upgrade path once it works:
    1. MySQL FULLTEXT indexes + MATCH ... AGAINST   (better ranking, still just SQL)
    2. Embeddings + a vector store                   (handles synonyms and longer phrases)
"""
import re
import unicodedata
from dataclasses import dataclass, field
from difflib import get_close_matches

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models.entities import (
    Building,
    BuildingDirectoryOffice,
    BuildingDirectoryRoom,
    BuildingDirectoryStaff,
    CampusOffice,
    Faculty,
    OfficeService,
    ServiceGuide,
)
from app.schemas.chat import ShowOnMap, SourceRef
from app.services.local_words import LOCAL_HOURS_WORDS, LOCAL_STOPWORDS, LOCAL_WORDS

# Words that carry no search value. "building"/"room" are here because nearly every record
# contains them (they'd match everything).
STOPWORDS = {
    "the", "a", "an", "is", "are", "was", "of", "in", "on", "at", "to", "for", "and", "or",
    "where", "what", "when", "who", "which", "how", "can", "does", "do", "i", "me", "my",
    "find", "located", "location", "there", "this", "that", "with", "from", "please",
    "building", "buildings", "room", "rooms", "office", "offices", "floor", "area", "main",
    "campus", "evsu", "ormoc",
    "tell", "about", "show", "take", "go", "get", "here", "need", "want", "know", "handle", "handles",
    "should", "would", "could", "will", "you", "your", "we", "be", "have", "has", "if", "much", "many",
    # Titles: "Sir Aseo" and "Prof. Morpos" must match on the surname only.
    "sir", "maam", "ma", "am", "mam", "mr", "mrs", "ms", "prof", "professor", "engr", "dr",
} | LOCAL_STOPWORDS


# Words that ask about opening hours. They pick the kind of answer, not the record.
HOURS_WORDS = {
    "time", "hour", "hours", "open", "opens", "opening", "close", "closes", "closing", "closed",
} | LOCAL_HOURS_WORDS

# Other ways to say a word -> the word the records use.
SYNONYMS = LOCAL_WORDS | {
    "lab": "laboratory", "labs": "laboratory", "pay": "payment", "food": "canteen",
    "eat": "canteen", "qa": "quality", "hr": "human",
}


def _words(text: str) -> list[str]:
    """Lowercase words without accents or possessives: "Director's Office" -> director, office."""
    plain = "".join(
        char
        for char in unicodedata.normalize("NFKD", text.casefold())
        if not unicodedata.combining(char)
    )
    plain = re.sub(r"\bdaan nga\b", "old", plain)  # Waray/Cebuano; "daan" alone is Tagalog for "way"
    return re.findall(r"[a-z0-9]+", re.sub(r"['’]s\b", "", plain))


def extract_keywords(question: str, max_keywords: int = 6) -> list[str]:
    """'Where is the IT Building?' -> ['it']   (only letters/digits survive)."""
    words = _words(question)
    # Waray "it" means "the" ("Hain it library?"), but "Hain it IT Building?" still asks for IT.
    for i, pair in enumerate(zip(words, words[1:])):
        if pair in {("hain", "it"), ("diin", "it"), ("ano", "it")}:
            if not STOPWORDS.issuperset(words[i + 2 :]):
                del words[i + 1]
            break
    keywords: list[str] = []
    for word in words:
        if word in STOPWORDS or word in HOURS_WORDS or word in keywords:
            continue
        keywords.append(word)  # short words like "it" or "cs" are kept: they're department codes
    return keywords[:max_keywords]


def _stem(word: str) -> str:
    """Drop a plural ending, so "scholarships" finds "scholarship" and "library" finds "libraries"."""
    for ending, shortest in (("ies", 5), ("y", 5), ("s", 3)):
        if word.endswith(ending) and len(word) - len(ending) >= shortest:
            return word[: -len(ending)]
    return word


def _found(keyword: str, words: set[str]) -> bool:
    """Whole words, or the start of one for longer keywords. Never the middle: "tor" is not
    in "laboratory"."""
    if keyword in words:
        return True
    keyword = SYNONYMS.get(keyword, keyword)
    if keyword in words:
        return True
    return len(keyword) > 3 and any(word.startswith(_stem(keyword)) for word in words)


def _fix_spelling(keywords: list[str], names: set[str], all_words: set[str]) -> list[str]:
    """Replace a word no record contains with the closest known one: "libary" -> "library".

    Only words from record names are offered, and the first letter must match, so an unrelated
    question is not bent into a campus one.
    """
    known = names | STOPWORDS | SYNONYMS.keys()
    fixed: list[str] = []
    for word in keywords:
        if len(word) >= 5 and word not in SYNONYMS and not _found(word, all_words):
            options = sorted(w for w in known if w[0] == word[0] and len(w) >= 5)
            word = next(iter(get_close_matches(word, options, n=1, cutoff=0.8)), word)
        if word not in STOPWORDS and word not in fixed:
            fixed.append(word)
    return fixed


Record = (
    Building
    | CampusOffice
    | ServiceGuide
    | OfficeService
    | BuildingDirectoryRoom
    | BuildingDirectoryOffice
    | Faculty
    | BuildingDirectoryStaff
)


@dataclass
class RetrievedContext:
    """Everything we found in MySQL for one question."""

    buildings: list[Building] = field(default_factory=list)
    rooms: list[BuildingDirectoryRoom] = field(default_factory=list)
    faculty: list[Faculty] = field(default_factory=list)
    directory_offices: list[BuildingDirectoryOffice] = field(default_factory=list)
    staff: list[BuildingDirectoryStaff] = field(default_factory=list)
    offices: list[CampusOffice] = field(default_factory=list)
    guides: list[ServiceGuide] = field(default_factory=list)
    # The one record that answers the question best, or None.
    best: Record | None = None
    # The one building this question is mostly about (used for "Show on map"), or None.
    focus_building: Building | None = None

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
            or self.directory_offices
            or self.staff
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
        for directory_office in self.directory_offices:
            floor = f" | floor: {directory_office.floor}" if directory_office.floor else ""
            lines.append(
                f"[BUILDING DIRECTORY OFFICE] {directory_office.building.name} | "
                f"{directory_office.name}{floor}"
            )
        for person in self.staff:
            floor = f" | floor: {person.office.floor}" if person.office.floor else ""
            lines.append(
                f"[STAFF] {person.name} | rank: {person.rank or 'not listed'} | "
                f"position: {person.position or 'not listed'} | "
                f"office: {person.office.building.name}, {person.office.name}{floor}"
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
            SourceRef(
                type="directory_office",
                id=office.id,
                label=f"{office.building.name} — {office.name}",
            )
            for office in self.directory_offices
        ]
        sources += [SourceRef(type="staff", id=p.id, label=p.name) for p in self.staff]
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


def _guide_office_slugs(guide: ServiceGuide) -> list[str]:
    return re.findall(r'"office_slug"\s*:\s*"([^"]+)"', guide.steps_json)


def _building_of(record: Record, offices: list[CampusOffice]) -> Building | None:
    if isinstance(record, Building):
        return record
    if isinstance(record, (OfficeService, BuildingDirectoryStaff)):
        return record.office.building
    if isinstance(record, Faculty):
        return record.room.building if record.room else None
    if isinstance(record, ServiceGuide):  # the first stop of the guide
        first_stop = next(iter(_guide_office_slugs(record)), None)
        return next((o.building for o in offices if o.slug == first_stop), None)
    return record.building


def _searchable_text(record: Record) -> tuple[str, str]:
    """(name, details). A match in the name counts for more than one in the details."""
    match record:
        case Building():
            return record.name, record.description or ""
        case CampusOffice():
            building = record.building.name if record.building else ""
            return f"{record.name} {record.slug}", (
                f"{record.category} {record.what_it_does} {record.room_or_floor} {building}"
            )
        case ServiceGuide():
            return record.question_title, f"{record.summary} {record.steps_json}"
        case OfficeService():
            return record.title, (
                f"{record.description or ''} {record.requirements_json} {record.office.name}"
            )
        case BuildingDirectoryRoom() | BuildingDirectoryOffice():
            return record.name, f"{record.floor} {record.building.name}"
        case Faculty():
            room = f"{record.room.name} {record.room.building.name}" if record.room else ""
            return record.name, f"{record.department} {room}"
        case BuildingDirectoryStaff():
            office = record.office
            return record.name, (
                f"{record.rank or ''} {record.position or ''} {office.name} {office.building.name}"
            )


def _load_records(db: Session) -> list[list[Record]]:
    """Every searchable record, one list per kind. Between equal matches, the earlier kind wins."""
    # shortcut: reads every record per question; move to MySQL FULLTEXT at a few thousand records.
    offices = list(
        db.scalars(
            select(CampusOffice)
            .options(joinedload(CampusOffice.building), joinedload(CampusOffice.services))
            .order_by(CampusOffice.sort_order, CampusOffice.name)
        ).unique()
    )
    return [
        list(db.scalars(select(Building).order_by(Building.name))),
        offices,
        list(db.scalars(select(ServiceGuide).order_by(ServiceGuide.id))),
        [service for office in offices for service in office.services],
        list(
            db.scalars(
                select(BuildingDirectoryRoom)
                .options(joinedload(BuildingDirectoryRoom.building))
                .order_by(BuildingDirectoryRoom.sort_order, BuildingDirectoryRoom.name)
            )
        ),
        list(
            db.scalars(
                select(BuildingDirectoryOffice)
                .options(joinedload(BuildingDirectoryOffice.building))
                .order_by(BuildingDirectoryOffice.sort_order, BuildingDirectoryOffice.name)
            )
        ),
        list(
            db.scalars(
                select(Faculty)
                .options(joinedload(Faculty.room).joinedload(BuildingDirectoryRoom.building))
                .order_by(Faculty.name)
            )
        ),
        list(
            db.scalars(
                select(BuildingDirectoryStaff)
                .options(
                    joinedload(BuildingDirectoryStaff.office).joinedload(
                        BuildingDirectoryOffice.building
                    )
                )
                # Seed rows such as "SASO HEAD (PLACEHOLDER)" are not real people.
                .where(BuildingDirectoryStaff.name.not_ilike("%(placeholder)%"))
                .order_by(BuildingDirectoryStaff.sort_order, BuildingDirectoryStaff.name)
            )
        ),
    ]


def _rank_records(
    kinds: list[list[Record]],
    question: str,
    selected: Building | None = None,
    typing: bool = False,
) -> list[tuple[int, Record]] | None:
    """(words matched, record) for every match, best first. None when there is nothing to search for.

    `typing` is for the search bar: the last word may be unfinished ("reg" -> "registrar"), and a
    word AGILA ignores ("office") is searched when the visitor typed nothing else.
    """
    offices = kinds[1]
    indexed = []
    for kind_index, records in enumerate(kinds):
        for record in records:
            name, details = _searchable_text(record)
            indexed.append((kind_index, record, set(_words(name)), set(_words(f"{name} {details}"))))
    keywords = extract_keywords(question)
    if typing and not keywords:
        keywords = _words(question)[:6]
    else:
        keywords = _fix_spelling(
            keywords,
            names=set().union(*(name_words for _, _, name_words, _ in indexed)),
            all_words=set().union(*(all_words for *_, all_words in indexed)),
        )
    if not keywords:
        return None

    def found(keyword: str, words: set[str]) -> bool:
        return _found(keyword, words) or (
            typing and keyword == keywords[-1] and any(word.startswith(keyword) for word in words)
        )

    asks_hours = not HOURS_WORDS.isdisjoint(_words(question))
    scored: list[tuple[tuple, Record]] = []
    for kind_index, record, name_words, all_words in indexed:
        hits = sum(found(keyword, all_words) for keyword in keywords)
        if not hits:
            continue
        # Words of the name nobody asked for: "Old Technology Building" has one more than
        # "Technology Building" when the question says only "technology".
        extra = sum(
            not any(found(keyword, {word}) for keyword in keywords)
            for word in name_words - STOPWORDS
        )
        rank = (
            hits,
            sum(found(keyword, name_words) for keyword in keywords),
            asks_hours and isinstance(record, CampusOffice),  # the only kind with hours
            extra == 0,
            selected is not None and _building_of(record, offices) is selected,
            -kind_index,
            -extra,
        )
        scored.append((rank, record))
    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [(rank[0], record) for rank, record in scored]


def search_records(db: Session, query: str, limit: int = 8) -> list[Record]:
    """Best matches for the search bar. Records that miss a word another record has are left out."""
    ranked = _rank_records(_load_records(db), query, typing=True) or []
    return [record for hits, record in ranked if hits == ranked[0][0]][:limit]


def retrieve_context(
    db: Session, question: str, building_id: int | None = None, limit: int = 8
) -> RetrievedContext:
    ctx = RetrievedContext()
    kinds = _load_records(db)
    buildings, offices, guides, _, rooms, directory_offices, _, _ = kinds

    # If the student clicked a building on the 3D map, always include it as context.
    selected = next((b for b in buildings if b.id == building_id), None)
    if selected:
        ctx.buildings.append(selected)

    ranked = _rank_records(kinds, question, selected)
    if ranked is None:
        # "Tell me about this building": nothing to search for, so the selected building is the focus.
        if selected:
            ctx.best = ctx.focus_building = selected
            ctx.rooms = [r for r in rooms if r.building_id == building_id][:limit]
            ctx.directory_offices = [
                o for o in directory_offices if o.building_id == building_id
            ][:limit]
        return ctx

    matches = [record for _, record in ranked]

    def matched(kind: type) -> list:
        return [record for record in matches if isinstance(record, kind)]

    ctx.buildings += [b for b in matched(Building)[:3] if b is not selected]
    ctx.rooms = matched(BuildingDirectoryRoom)[:limit]
    ctx.directory_offices = matched(BuildingDirectoryOffice)[:limit]
    ctx.staff = matched(BuildingDirectoryStaff)[:limit]
    ctx.faculty = matched(Faculty)[:limit]
    ctx.guides = matched(ServiceGuide)

    # An office also belongs in the context when one of its services, or a guide that visits it, matched.
    office_ids = {office.id for office in matched(CampusOffice)}
    office_ids |= {service.office_id for service in matched(OfficeService)}
    guide_slugs = {slug for guide in ctx.guides for slug in _guide_office_slugs(guide)}
    ctx.offices = [
        office
        for office in offices
        if office.id in office_ids
        or office.slug in guide_slugs
        or (selected and office.building_id == building_id)
    ]

    if matches:
        ctx.best = matches[0]
        ctx.focus_building = _building_of(ctx.best, offices)
    return ctx
