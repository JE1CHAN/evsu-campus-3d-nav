"""Mock (rule-based) chat provider: answers from the database with no AI and no API key.

Used while CHAT_PROVIDER=mock. It only ever states facts that are in MySQL (building name,
description, room number and purpose, faculty office). If the database has nothing, it says
so and the browser shows the suggestion chips again. It never invents locations.
"""
from dataclasses import dataclass

from app.models.entities import Building
from app.services.retrieval import RetrievedContext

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
    """Pick the best answer: a named building first, then a room, then a faculty member."""
    building = ctx.focus_building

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
        purpose = room.purpose or "That room"
        text = f"{purpose} is Room {room.room_number} in the {room.building.name}."
        return MockReply(text, True, room.building)

    # 3. A person
    if ctx.faculty:
        person = ctx.faculty[0]
        if person.room:
            text = (f"{person.name} ({person.department}) is in the {person.room.building.name}, "
                    f"Room {person.room.room_number}.")
            if person.schedule:
                text += f" Schedule: {person.schedule}."
            return MockReply(text, True, person.room.building)
        return MockReply(f"{person.name} ({person.department}) is listed, but no office is recorded yet.", True)

    # 4. Only a partial match, or the building selected on the map ("Tell me about this building")
    if building:
        text = f"Here is the {building.name}."
        if building.description:
            text += f" {building.description}"
        return MockReply(text, True, building)

    return MockReply(FALLBACK, False)
