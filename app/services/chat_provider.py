"""Mock (rule-based) chat provider: answers from the database with no AI and no API key.

Used while CHAT_PROVIDER=mock. It only states facts stored in MySQL. If the database has
nothing relevant, it says so and the browser shows the suggestion chips again.
"""
from dataclasses import dataclass

from app.models.entities import Building
from app.services.retrieval import RetrievedContext, extract_keywords

FALLBACK = (
    "I'm not sure about that yet. I can help you find buildings, rooms and offices on campus. "
    "Try one of the suggestions below, or ask for a building by name."
)


@dataclass
class MockReply:
    text: str
    matched: bool                      # False = nothing found, show the fallback chips
    focus: Building | None = None


def mock_answer(ctx: RetrievedContext) -> MockReply:
    """Pick the best answer from a named building, room, faculty member, or office."""
    building = ctx.focus_building
    question_keywords = extract_keywords(ctx.question)

    # 1. The question named a building ("Where is the library?")
    if ctx.name_matched and building:
        text = f"I found the {building.name}."
        if building.description:
            text += f" {building.description}"
        text += " Tap Show on map and I'll point it out."
        return MockReply(text, True, building)

    # 2. A room ("computer laboratory")
    if ctx.rooms:
        room = ctx.rooms[0]
        location = room.building.name
        if room.floor:
            location += f", {room.floor}"
        text = f"{room.name} is in {location}."
        return MockReply(text, True, room.building)

    # 3. A person
    if ctx.faculty:
        person = ctx.faculty[0]
        if person.room:
            text = (
                f"{person.name} ({person.department}) is in the "
                f"{person.room.building.name}, {person.room.name}."
            )
            if person.schedule:
                text += f" Schedule: {person.schedule}."
            return MockReply(text, True, person.room.building)
        return MockReply(f"{person.name} ({person.department}) is listed, but no office is recorded yet.", True)

    named_office = next(
        (
            office
            for office in ctx.offices
            if any(keyword in office.name.casefold() for keyword in question_keywords)
        ),
        None,
    )
    if named_office:
        location = (
            f"{named_office.room_or_floor}, {named_office.building.name}"
            if named_office.building
            else named_office.room_or_floor
        )
        text = (
            f"{named_office.name} is located at {location}. "
            f"Hours: {named_office.hours_label} {named_office.what_it_does}"
        )
        return MockReply(text, True, named_office.building)

    if ctx.guides:
        guide = ctx.guides[0]
        text = (
            f"{guide.question_title} {guide.summary} "
            "The service guide lists the ordered stops and documents."
        )
        return MockReply(text, True, ctx.focus_building)

    if ctx.offices:
        office = ctx.offices[0]
        matched_service = next(
            (
                service
                for service in office.services
                if any(
                    keyword in f"{service.title} {service.description or ''} "
                    f"{service.requirements_json}".casefold()
                    for keyword in question_keywords
                )
            ),
            None,
        )
        if matched_service:
            text = (
                f"{matched_service.title} at {office.name}: "
                f"{matched_service.description or 'Description not listed.'} "
                f"Requirements: {matched_service.requirements_json}. "
                f"Hours: {office.hours_label}."
            )
        else:
            text = (
                f"{office.name}: {office.what_it_does} "
                f"Hours: {office.hours_label}."
            )
        return MockReply(text, True, office.building)

    # 4. Only a partial match, or the building selected on the map ("Tell me about this building")
    if building:
        text = f"Here is the {building.name}."
        if building.description:
            text += f" {building.description}"
        return MockReply(text, True, building)

    return MockReply(FALLBACK, False)
