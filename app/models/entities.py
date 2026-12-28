"""SQLAlchemy ORM models — these mirror database/schema.sql table-for-table.

models/  = how data is stored in MySQL   (SQLAlchemy)
schemas/ = how data travels over the API (Pydantic)
Keeping them separate means a DB change doesn't silently change your API.
"""
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    JSON,
    Numeric,
    String,
    Text,
    func,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class Building(Base):
    __tablename__ = "buildings"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), unique=True)
    spline_object_name: Mapped[str | None] = mapped_column(String(100), unique=True)
    description: Mapped[str | None] = mapped_column(Text)

    directory_rooms: Mapped[list["BuildingDirectoryRoom"]] = relationship(
        back_populates="building",
        cascade="all, delete-orphan",
        order_by="BuildingDirectoryRoom.sort_order",
    )
    directory_offices: Mapped[list["BuildingDirectoryOffice"]] = relationship(
        back_populates="building",
        cascade="all, delete-orphan",
        order_by="BuildingDirectoryOffice.sort_order",
    )
    events: Mapped[list["CampusEvent"]] = relationship(back_populates="building")
    offices: Mapped[list["CampusOffice"]] = relationship(back_populates="building")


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
    is_published: Mapped[bool] = mapped_column(Boolean, default=True)
    external_id: Mapped[str | None] = mapped_column(String(255), unique=True)
    source: Mapped[str] = mapped_column(String(32), default="local")
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now()
    )

    building: Mapped[Building | None] = relationship(back_populates="events")


class CampusOffice(Base):
    __tablename__ = "offices"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    slug: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    category: Mapped[str] = mapped_column(
        String(32), nullable=False, default="student_services", index=True
    )
    what_it_does: Mapped[str] = mapped_column(Text, nullable=False)
    hours_label: Mapped[str] = mapped_column(String(120), nullable=False)
    open_hour: Mapped[int] = mapped_column(Integer, nullable=False, default=8)
    # 16.5 = 4:30 PM
    close_hour: Mapped[float] = mapped_column(
        Numeric(4, 2, asdecimal=False), nullable=False, default=17
    )
    open_days: Mapped[str] = mapped_column(String(32), nullable=False, default="1,2,3,4,5")
    room_or_floor: Mapped[str] = mapped_column(String(120), nullable=False)
    building_id: Mapped[int | None] = mapped_column(
        ForeignKey("buildings.id", ondelete="SET NULL")
    )
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    building: Mapped[Building | None] = relationship(back_populates="offices")
    services: Mapped[list["OfficeService"]] = relationship(
        back_populates="office",
        order_by="OfficeService.sort_order",
        cascade="all, delete-orphan",
    )


class OfficeService(Base):
    __tablename__ = "office_services"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    office_id: Mapped[int] = mapped_column(
        ForeignKey("offices.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    requirements_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    processing_time: Mapped[str | None] = mapped_column(String(80))
    fee_note: Mapped[str | None] = mapped_column(String(120))
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    office: Mapped[CampusOffice] = relationship(back_populates="services")


class ServiceGuide(Base):
    __tablename__ = "service_guides"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    slug: Mapped[str] = mapped_column(String(64), nullable=False, unique=True, index=True)
    question_title: Mapped[str] = mapped_column(String(200), nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    steps_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")


class BuildingDirectoryRoom(Base):
    __tablename__ = "building_directory_rooms"

    id: Mapped[int] = mapped_column(primary_key=True)
    building_id: Mapped[int] = mapped_column(
        ForeignKey("buildings.id", ondelete="CASCADE")
    )
    name: Mapped[str] = mapped_column(String(255))
    floor: Mapped[str] = mapped_column(String(60), default="")
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    building: Mapped[Building] = relationship(back_populates="directory_rooms")
    faculty: Mapped[list["Faculty"]] = relationship(
        back_populates="room",
        order_by="Faculty.name",
    )


class BuildingDirectoryOffice(Base):
    __tablename__ = "building_directory_offices"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    building_id: Mapped[int] = mapped_column(
        ForeignKey("buildings.id", ondelete="CASCADE")
    )
    name: Mapped[str] = mapped_column(String(200))
    floor: Mapped[str] = mapped_column(String(60), default="")
    sort_order: Mapped[int] = mapped_column(Integer, default=0)

    building: Mapped[Building] = relationship(back_populates="directory_offices")
    staff: Mapped[list["BuildingDirectoryStaff"]] = relationship(
        back_populates="office",
        cascade="all, delete-orphan",
        order_by="BuildingDirectoryStaff.sort_order",
    )


class BuildingDirectoryStaff(Base):
    __tablename__ = "building_directory_staff"

    id: Mapped[int] = mapped_column(primary_key=True)
    office_id: Mapped[str] = mapped_column(
        ForeignKey("building_directory_offices.id", ondelete="CASCADE")
    )
    name: Mapped[str] = mapped_column(String(150))
    rank: Mapped[str | None] = mapped_column("staff_rank", String(120))
    position: Mapped[str | None] = mapped_column(String(200))
    email: Mapped[str | None] = mapped_column(String(254))
    avatar: Mapped[str | None] = mapped_column(String(500))
    specializations: Mapped[list[str] | None] = mapped_column(JSON)
    education: Mapped[list[str] | None] = mapped_column(JSON)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)

    office: Mapped[BuildingDirectoryOffice] = relationship(back_populates="staff")


class Faculty(Base):
    __tablename__ = "faculty"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(150))
    department: Mapped[str] = mapped_column(String(120))
    room_id: Mapped[int | None] = mapped_column(
        ForeignKey("building_directory_rooms.id", ondelete="SET NULL")
    )
    schedule: Mapped[str | None] = mapped_column(Text)

    room: Mapped[BuildingDirectoryRoom | None] = relationship(back_populates="faculty")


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


class AdminCredential(Base):
    __tablename__ = "admin_credentials"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    password_hash: Mapped[str] = mapped_column(String(512), nullable=False)
    auth_version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now()
    )


class AdminAccount(Base):
    """A person's own sign-in. The built-in "admin" is not here: see AdminCredential and .env."""

    __tablename__ = "admin_accounts"

    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(32), unique=True)
    display_name: Mapped[str] = mapped_column(String(120))
    role: Mapped[str] = mapped_column(String(16), default="staff")
    password_hash: Mapped[str] = mapped_column(String(512))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    # Raised to sign the account out everywhere.
    auth_version: Mapped[int] = mapped_column(Integer, default=1)


class AdminChangeLog(Base):
    __tablename__ = "admin_change_log"

    id: Mapped[int] = mapped_column(primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime)  # UTC
    # Copies, so an entry still reads right after the account or item changes.
    username: Mapped[str] = mapped_column(String(32), index=True)
    display_name: Mapped[str] = mapped_column(String(120))
    action: Mapped[str] = mapped_column(String(40))
    item_type: Mapped[str] = mapped_column(String(40))
    item_name: Mapped[str] = mapped_column(String(255))
    changes: Mapped[list[dict[str, str]]] = mapped_column(JSON)


class AdminRecoveryEmail(Base):
    """One row, set on the admin page. It replaces ADMIN_RECOVERY_EMAIL from .env."""

    __tablename__ = "admin_recovery_email"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254))
    # Made with ADMIN_SECRET, so the server reset, which changes the secret, also drops this address.
    signature: Mapped[str] = mapped_column(String(64))


class AdminPasswordReset(Base):
    __tablename__ = "admin_password_reset_tokens"

    # Keep the legacy SQL column name while storing only the code HMAC, never plaintext.
    code_hash: Mapped[str] = mapped_column("token_hash", String(64), primary_key=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False, index=True)
    attempt_count: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default="0"
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now()
    )
