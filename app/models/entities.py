"""SQLAlchemy ORM models — these mirror database/schema.sql table-for-table.

models/  = how data is stored in MySQL   (SQLAlchemy)
schemas/ = how data travels over the API (Pydantic)
Keeping them separate means a DB change doesn't silently change your API.
"""
from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class Building(Base):
    __tablename__ = "buildings"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True)
    spline_object_name: Mapped[str | None] = mapped_column(String(100), unique=True)
    description: Mapped[str | None] = mapped_column(Text)

    rooms: Mapped[list["Room"]] = relationship(
        back_populates="building",
        cascade="all, delete-orphan",
        order_by="Room.room_number",
    )
    events: Mapped[list["CampusEvent"]] = relationship(back_populates="building")


class CampusEvent(Base):
    __tablename__ = "events"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    category: Mapped[str] = mapped_column(String(32), default="event")
    starts_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    ends_at: Mapped[datetime | None] = mapped_column(DateTime)
    venue_label: Mapped[str] = mapped_column(String(160))
    building_id: Mapped[int | None] = mapped_column(
        ForeignKey("buildings.id", ondelete="SET NULL")
    )
    description: Mapped[str | None] = mapped_column(Text)
    organizer: Mapped[str] = mapped_column(String(120), default="SASO")
    status: Mapped[str] = mapped_column(String(24), default="tentative")
    external_id: Mapped[str | None] = mapped_column(String(255), unique=True)
    source: Mapped[str] = mapped_column(String(32), default="local")
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now()
    )

    building: Mapped[Building | None] = relationship(back_populates="events")


class Room(Base):
    __tablename__ = "rooms"

    id: Mapped[int] = mapped_column(primary_key=True)
    building_id: Mapped[int] = mapped_column(ForeignKey("buildings.id", ondelete="CASCADE"))
    room_number: Mapped[str] = mapped_column(String(30))
    purpose: Mapped[str | None] = mapped_column(String(255))

    building: Mapped[Building] = relationship(back_populates="rooms")
    faculty: Mapped[list["Faculty"]] = relationship(back_populates="room")


class Faculty(Base):
    __tablename__ = "faculty"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(150))
    department: Mapped[str] = mapped_column(String(120))
    room_id: Mapped[int | None] = mapped_column(ForeignKey("rooms.id", ondelete="SET NULL"))
    schedule: Mapped[str | None] = mapped_column(Text)

    room: Mapped[Room | None] = relationship(back_populates="faculty")


class SearchLog(Base):
    __tablename__ = "search_logs"

    # BigInteger in MySQL, plain Integer in SQLite (SQLite only auto-increments INTEGER keys;
    # this lets the same model work in our unit tests).
    id: Mapped[int] = mapped_column(
        BigInteger().with_variant(Integer, "sqlite"), primary_key=True
    )
    user_query: Mapped[str] = mapped_column(String(500))
    timestamp: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class TrendingFAQ(Base):
    __tablename__ = "trending_faqs"

    id: Mapped[int] = mapped_column(primary_key=True)
    clustered_topic: Mapped[str] = mapped_column(String(255))
    frequency_count: Mapped[int] = mapped_column(Integer, default=0)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now()
    )
