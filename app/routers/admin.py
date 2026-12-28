"""Staff API for editing events, directory rooms, buildings, and campus services."""
import hmac
import json
import logging
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import NoReturn

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from pydantic import TypeAdapter, ValidationError
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session, selectinload

from app.config import Settings, get_settings
from app.database import get_db
from app.models.entities import (
    AdminAccount,
    AdminChangeLog,
    AdminCredential,
    AdminPasswordReset,
    AdminRecoveryEmail,
    Building,
    BuildingDirectoryOffice,
    BuildingDirectoryRoom,
    BuildingDirectoryStaff,
    CampusOffice,
    CampusEvent,
    OfficeService,
    ServiceGuide,
)
from app.schemas.admin import (
    AccountIn,
    AccountOut,
    AccountPasswordIn,
    AccountPatch,
    BuildingAdminOut,
    BuildingPatch,
    ChangeLogOut,
    DirectoryOfficeAdminOut,
    DirectoryOfficeIn,
    DirectoryOfficePatch,
    DirectoryRoomAdminOut,
    DirectoryRoomIn,
    DirectoryRoomPatch,
    DirectoryStaffAdminOut,
    DirectoryStaffIn,
    DirectoryStaffPatch,
    EventAdminOut,
    EventIn,
    GuideAdminIn,
    GuideAdminOut,
    GuideStepAdmin,
    AdminPasswordResetRequestIn,
    AdminPasswordResetIn,
    LoginIn,
    MeOut,
    OfficeHoursIn,
    OwnPasswordIn,
    RecoveryEmailIn,
    RecoveryEmailOut,
    ServiceAdminIn,
    ServiceAdminOut,
    ServiceOfficeAdminOut,
)
from app.services import change_log, events_provider, google_calendar
from app.services.admin_recovery import (
    AdminRecoveryEmailError,
    recovery_email_configured,
    send_password_reset_email,
    send_recovery_email_changed,
)
from app.services.google_calendar import GoogleCalendarWriteError
from app.routers import admin_auth as auth

logger = logging.getLogger(__name__)
_MANILA_TZ = timezone(timedelta(hours=8))
_RESET_CODE_TTL_MINUTES = 10
_RESET_CODE_MAX_ATTEMPTS = 5
_DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
_GUIDE_STEPS = TypeAdapter(list[GuideStepAdmin])
_TEXT_COLUMN_BYTES = 65_535  # MySQL TEXT
router = APIRouter(prefix="/admin", tags=["admin"])
guarded = APIRouter(dependencies=[Depends(auth.require_admin)])
# Accounts, the change log, and the map's own data (buildings and rooms).
main_only = APIRouter(dependencies=[Depends(auth.require_main_admin)])
_LOG_PAGE = 100


def problem(status: int, message: str, field: str | None = None) -> HTTPException:
    return HTTPException(status, {"message": message, "field": field})


def _missing(what: str) -> NoReturn:
    raise problem(404, f"{what} not found. It may have been removed; reload the page.")


def _service_requirements(service: OfficeService) -> list[str]:
    try:
        requirements = json.loads(service.requirements_json)
    except (TypeError, json.JSONDecodeError):
        requirements = None
    if not isinstance(requirements, list) or not all(
        isinstance(item, str) for item in requirements
    ):
        logger.error("Invalid stored service requirements: office_service:%s", service.id)
        raise problem(
            500,
            "Stored service requirements are invalid. Please contact an administrator.",
        )
    return requirements


def _service_out(service: OfficeService) -> ServiceAdminOut:
    return ServiceAdminOut(
        id=service.id,
        office_id=service.office_id,
        title=service.title,
        description=service.description,
        requirements=_service_requirements(service),
        processing_time=service.processing_time,
        fee_note=service.fee_note,
    )


def _clock(hour: float) -> str:
    whole, minutes = divmod(round(hour * 60), 60)
    return f"{whole % 12 or 12}:{minutes:02d} {'PM' if 12 <= whole < 24 else 'AM'}"


def _day_label(days: list[int]) -> str:
    """[1,2,3,4,5] -> "Mon–Fri"; [1,3,6,7] -> "Mon, Wed, Sat, Sun"."""
    runs: list[list[int]] = []
    for day in days:
        if runs and day == runs[-1][-1] + 1:
            runs[-1].append(day)
        else:
            runs.append([day])
    return ", ".join(
        f"{_DAY_NAMES[run[0] - 1]}–{_DAY_NAMES[run[-1] - 1]}"
        if len(run) > 2
        else ", ".join(_DAY_NAMES[day - 1] for day in run)
        for run in runs
    )


def _hours_label(body: OfficeHoursIn) -> str:
    """Built from the same values as the kiosk's open/closed badge, so the two always agree."""
    label = f"{_day_label(body.open_days)} · {_clock(body.open_hour)} – {_clock(body.close_hour)}"
    return f"{label} ({body.hours_note})" if body.hours_note else label


def _service_office_out(office: CampusOffice) -> ServiceOfficeAdminOut:
    note = re.search(r"\(([^()]+)\)\s*$", office.hours_label)
    return ServiceOfficeAdminOut(
        id=office.id,
        slug=office.slug,
        name=office.name,
        building_id=office.building_id,
        building_name=office.building.name if office.building else None,
        room_or_floor=office.room_or_floor,
        open_hour=office.open_hour,
        close_hour=office.close_hour,
        open_days=[int(day) for day in re.findall(r"[1-7]", office.open_days)],
        hours_label=office.hours_label,
        hours_note=note[1] if note else None,
        services=[_service_out(service) for service in office.services],
    )


@guarded.get("/services", response_model=list[ServiceOfficeAdminOut])
def list_admin_services(db: Session = Depends(get_db)) -> list[ServiceOfficeAdminOut]:
    offices = db.scalars(
        select(CampusOffice)
        .options(selectinload(CampusOffice.services), selectinload(CampusOffice.building))
        .order_by(CampusOffice.sort_order, CampusOffice.name)
    )
    return [_service_office_out(office) for office in offices]


@guarded.put("/services/offices/{office_id}", response_model=ServiceOfficeAdminOut)
def edit_office_hours(
    office_id: int, body: OfficeHoursIn, db: Session = Depends(get_db)
) -> ServiceOfficeAdminOut:
    office = db.get(CampusOffice, office_id)
    if not office:
        _missing("Office")
    _check_event_building(db, body.building_id)
    office.building_id = body.building_id
    office.room_or_floor = body.room_or_floor
    office.open_hour = body.open_hour
    office.close_hour = body.close_hour
    office.open_days = ",".join(str(day) for day in body.open_days)
    office.hours_label = _hours_label(body)
    db.flush()
    db.refresh(office)
    if office.close_hour != body.close_hour:  # an old whole-number column rounds 4:30 PM to 5
        db.rollback()
        raise problem(
            409,
            "This database only stores whole hours. Ask the developer to run "
            "database/migrate_office_half_hours.sql.",
            "close_hour",
        )
    db.commit()
    return _service_office_out(office)


def _guide_out(guide: ServiceGuide) -> GuideAdminOut:
    try:
        steps = _GUIDE_STEPS.validate_json(guide.steps_json)
    except ValidationError as exc:
        logger.error("Invalid stored guide steps: service_guide:%s", guide.id)
        raise problem(
            500, "The stored guide steps are invalid. Please contact an administrator."
        ) from exc
    return GuideAdminOut(
        id=guide.id,
        question_title=guide.question_title,
        summary=guide.summary,
        steps=steps,
    )


@guarded.get("/services/guides", response_model=list[GuideAdminOut])
def list_guides(db: Session = Depends(get_db)) -> list[GuideAdminOut]:
    return [_guide_out(guide) for guide in db.scalars(select(ServiceGuide).order_by(ServiceGuide.id))]


@guarded.put("/services/guides/{guide_id}", response_model=GuideAdminOut)
def edit_guide(
    guide_id: int, body: GuideAdminIn, db: Session = Depends(get_db)
) -> GuideAdminOut:
    guide = db.get(ServiceGuide, guide_id)
    if not guide:
        _missing("Guide")
    known_offices = set(db.scalars(select(CampusOffice.slug)))
    if any(step.office_slug not in known_offices for step in body.steps):
        raise problem(422, "That office no longer exists. Choose another.", "office_slug")
    # Not ASCII-escaped: AGILA searches this text, and "ñ" must stay readable.
    steps_json = json.dumps(
        [{"step": number, **step.model_dump()} for number, step in enumerate(body.steps, 1)],
        ensure_ascii=False,
    )
    if len(steps_json.encode()) > _TEXT_COLUMN_BYTES:
        raise problem(422, "The guide is too long. Shorten some of the steps.")
    guide.question_title = body.question_title
    guide.summary = body.summary
    guide.steps_json = steps_json
    db.commit()
    return _guide_out(guide)


@guarded.post(
    "/services/offices/{office_id}/services",
    response_model=ServiceAdminOut,
    status_code=201,
)
def add_admin_service(
    office_id: int, body: ServiceAdminIn, db: Session = Depends(get_db)
) -> ServiceAdminOut:
    office = db.get(CampusOffice, office_id)
    if not office:
        _missing("Office")
    current_order = db.scalar(
        select(func.max(OfficeService.sort_order)).where(
            OfficeService.office_id == office_id
        )
    ) or 0
    service = OfficeService(
        office_id=office_id,
        title=body.title,
        description=body.description,
        requirements_json=json.dumps(body.requirements),
        processing_time=body.processing_time,
        fee_note=body.fee_note,
        sort_order=current_order + 1,
    )
    db.add(service)
    db.commit()
    db.refresh(service)
    return _service_out(service)


@guarded.put("/services/{service_id}", response_model=ServiceAdminOut)
def edit_admin_service(
    service_id: int, body: ServiceAdminIn, db: Session = Depends(get_db)
) -> ServiceAdminOut:
    service = db.get(OfficeService, service_id)
    if not service:
        _missing("Service")
    service.title = body.title
    service.description = body.description
    service.requirements_json = json.dumps(body.requirements)
    service.processing_time = body.processing_time
    service.fee_note = body.fee_note
    db.commit()
    db.refresh(service)
    return _service_out(service)


@guarded.delete("/services/{service_id}", status_code=204)
def delete_admin_service(service_id: int, db: Session = Depends(get_db)) -> None:
    service = db.get(OfficeService, service_id)
    if not service:
        _missing("Service")
    db.delete(service)
    db.commit()


def _set_session(
    request: Request, response: Response, settings: Settings, admin: auth.Admin
) -> None:
    # No max_age: the browser drops the cookie when it closes. The token still expires by itself.
    response.set_cookie(
        auth.COOKIE,
        auth.make_token(settings, auth_version=admin.auth_version, account_id=admin.id),
        httponly=True,
        samesite="strict",
        secure=request.url.scheme == "https",
        path="/",
    )


@router.post("/login", response_model=MeOut)
def login(
    body: LoginIn,
    request: Request,
    response: Response,
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> auth.Admin:
    credential = auth.load_credential(db)
    if not settings.admin_password and credential is None:
        raise problem(503, "The admin page is switched off. Set ADMIN_PASSWORD in .env.")
    if credential is not None and not settings.admin_secret:
        raise problem(503, "Set ADMIN_SECRET in .env to sign admin sessions.")
    ip = request.client.host if request.client else "?"
    if auth.too_many_fails(ip):
        raise problem(429, "Too many wrong passwords. Wait 5 minutes and try again.", "password")
    username = body.username.strip().lower()
    account = auth.load_account(db, username)  # also for "admin": reports a database not yet updated
    if username == auth.BUILT_IN_USERNAME:
        stored_hash = credential.password_hash if credential else None
        correct = auth.password_ok(settings, body.password, stored_hash)
    else:
        correct = auth.account_password_ok(account, body.password)
    if not correct:
        auth.record_fail(ip, username)
        raise problem(401, "That username or password is not right.", "password")
    auth.clear_fails(ip, username)
    if username == auth.BUILT_IN_USERNAME:
        admin = auth.built_in_admin(credential)
    elif not account.is_active:
        raise problem(403, "This account is turned off. Ask the main admin.")
    else:
        _need_secret(settings)
        admin = auth.account_admin(account)
    _set_session(request, response, settings, admin)
    return admin


def _need_secret(settings: Settings) -> None:
    # Without it, cookies are signed with the main password, which staff could then guess offline.
    if not settings.admin_secret:
        raise problem(409, "Set ADMIN_SECRET in .env on the server and restart it first.")


def _send_reset_email(settings: Settings, code: str) -> None:
    try:
        send_password_reset_email(settings, code)
    except AdminRecoveryEmailError as exc:
        logger.error("Password reset email was not sent: %s", exc)


@router.post("/forgot-password")
def forgot_password(
    body: AdminPasswordResetRequestIn,
    request: Request,
    background: BackgroundTasks,
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    credential = auth.load_credential(db)
    if not settings.admin_password and credential is None:
        raise problem(503, "The admin page is switched off. Set ADMIN_PASSWORD in .env.")
    if credential is not None and not settings.admin_secret:
        raise problem(503, "Set ADMIN_SECRET in .env to sign admin sessions.")
    settings = auth.with_recovery_email(db, settings)
    if not recovery_email_configured(settings):
        raise problem(503, "Email password recovery is not configured on the server.")

    ip = request.client.host if request.client else "?"
    if auth.too_many_recovery_requests(ip):
        raise problem(429, "Too many reset requests. Wait 15 minutes and try again.")

    configured_email = settings.admin_recovery_email.strip().casefold()
    if hmac.compare_digest(
        body.email.casefold().encode("utf-8"), configured_email.encode("utf-8")
    ):
        code = f"{secrets.randbelow(1_000_000):06d}"
        code_hash = auth.reset_code_hash(settings, code)
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        db.execute(delete(AdminPasswordReset))
        db.add(
            AdminPasswordReset(
                code_hash=code_hash,
                expires_at=now + timedelta(minutes=_RESET_CODE_TTL_MINUTES),
                attempt_count=0,
            )
        )
        db.commit()
        # Sent after the reply, so neither an error nor a delay reveals that the address matched.
        background.add_task(_send_reset_email, settings, code)

    return {
        "message": (
            "If the address matches the configured admin recovery email, "
            "password reset instructions will be sent."
        )
    }


@router.post("/reset-password")
def reset_password(
    body: AdminPasswordResetIn,
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    current_credential = auth.load_credential(db)
    if not settings.admin_password and current_credential is None:
        raise problem(503, "The admin page is switched off. Set ADMIN_PASSWORD in .env.")
    if current_credential is not None and not settings.admin_secret:
        raise problem(503, "Set ADMIN_SECRET in .env to sign admin sessions.")

    settings = auth.with_recovery_email(db, settings)
    submitted_email = body.email.casefold().encode("utf-8")
    configured_email = settings.admin_recovery_email.strip().casefold().encode("utf-8")
    if not hmac.compare_digest(submitted_email, configured_email):
        raise problem(400, "The code is incorrect or has expired. Request a new one.")

    now = datetime.now(timezone.utc).replace(tzinfo=None)
    reset = db.scalar(
        select(AdminPasswordReset)
        .where(AdminPasswordReset.expires_at > now)
        .order_by(AdminPasswordReset.created_at.desc())
        .limit(1)
        .with_for_update()
    )
    if reset is None:
        raise problem(400, "The code is incorrect or has expired. Request a new one.")
    if not hmac.compare_digest(
        reset.code_hash, auth.reset_code_hash(settings, body.code)
    ):
        reset.attempt_count += 1
        if reset.attempt_count >= _RESET_CODE_MAX_ATTEMPTS:
            db.delete(reset)
        db.commit()
        raise problem(400, "The code is incorrect or has expired. Request a new one.")

    credential = _save_built_in_password(db, body.new_password)
    db.delete(reset)
    db.execute(delete(AdminPasswordReset))
    db.info["admin"] = auth.built_in_admin(credential)
    change_log.record(db, "Reset password by email", "account", auth.BUILT_IN_USERNAME)
    db.commit()
    return {"ok": True}


def _save_built_in_password(db: Session, password: str) -> AdminCredential:
    """Replaces ADMIN_PASSWORD from .env, and signs out every built-in admin session."""
    credential = db.scalar(
        select(AdminCredential)
        .where(AdminCredential.id == 1)
        .with_for_update()
    )
    if credential is None:
        credential = AdminCredential(
            id=1,
            password_hash=auth.hash_password(password),
            auth_version=1,
        )
        db.add(credential)
    else:
        credential.password_hash = auth.hash_password(password)
        credential.auth_version += 1
    return credential


@router.post("/logout")
def logout(response: Response) -> dict[str, bool]:
    response.delete_cookie(auth.COOKIE, path="/")
    return {"ok": True}


@guarded.get("/me", response_model=MeOut)
def me(admin: auth.Admin = Depends(auth.require_admin)) -> auth.Admin:
    return admin


def _check_own_password(
    request: Request, db: Session, settings: Settings, admin: auth.Admin, given: str
) -> None:
    ip = request.client.host if request.client else "?"
    if auth.too_many_fails(ip):
        raise problem(429, "Too many wrong passwords. Wait 5 minutes and try again.", "current_password")
    if admin.id:
        correct = auth.account_password_ok(db.get(AdminAccount, admin.id), given)
    else:
        credential = auth.load_credential(db)
        correct = auth.password_ok(settings, given, credential.password_hash if credential else None)
    if not correct:
        auth.record_fail(ip, admin.username)
        raise problem(422, "That is not your current password.", "current_password")
    auth.clear_fails(ip, admin.username)


@guarded.post("/me/password", status_code=204)
def change_own_password(
    body: OwnPasswordIn,
    request: Request,
    response: Response,
    admin: auth.Admin = Depends(auth.require_admin),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> None:
    _need_secret(settings)
    _check_own_password(request, db, settings, admin, body.current_password)
    if admin.id:
        account = db.get(AdminAccount, admin.id)
        account.password_hash = auth.hash_password(body.new_password)
        account.auth_version += 1
        admin = auth.account_admin(account)
    else:
        admin = auth.built_in_admin(_save_built_in_password(db, body.new_password))
    change_log.record(db, "Changed own password", "account", admin.username)
    db.commit()
    _set_session(request, response, settings, admin)  # stay signed in here, signed out elsewhere


@main_only.get("/accounts", response_model=list[AccountOut])
def list_accounts(db: Session = Depends(get_db)) -> list[AccountOut]:
    built_in = MeOut.model_validate(auth.built_in_admin(None)).model_dump()
    accounts = db.scalars(select(AdminAccount).order_by(AdminAccount.display_name))
    return [
        AccountOut(id=0, is_active=True, **built_in),
        *(AccountOut.model_validate(account) for account in accounts),
    ]


@main_only.post("/accounts", response_model=AccountOut, status_code=201)
def add_account(
    body: AccountIn, settings: Settings = Depends(get_settings), db: Session = Depends(get_db)
) -> AdminAccount:
    _need_secret(settings)
    if body.username == auth.BUILT_IN_USERNAME or auth.load_account(db, body.username):
        raise problem(409, "That username is taken. Choose another.", "username")
    account = AdminAccount(
        **body.model_dump(exclude={"password"}),
        password_hash=auth.hash_password(body.password),
        is_active=True,
    )
    db.add(account)
    db.commit()
    return account


def _other_account(db: Session, account_id: int, admin: auth.Admin) -> AdminAccount:
    if account_id == admin.id:
        raise problem(409, "You cannot do this to your own account.")
    account = db.get(AdminAccount, account_id)
    if not account:
        _missing("Account")
    return account


@main_only.patch("/accounts/{account_id}", response_model=AccountOut)
def edit_account(
    account_id: int,
    body: AccountPatch,
    admin: auth.Admin = Depends(auth.require_admin),
    db: Session = Depends(get_db),
) -> AdminAccount:
    account = _other_account(db, account_id, admin)
    for key, value in body.model_dump(exclude_none=True).items():
        setattr(account, key, value)
    if body.is_active is False:
        account.auth_version += 1  # turning it on again must not revive an old sign-in
    db.commit()
    return account


@main_only.post("/accounts/{account_id}/password", status_code=204)
def reset_account_password(
    account_id: int,
    body: AccountPasswordIn,
    admin: auth.Admin = Depends(auth.require_admin),
    db: Session = Depends(get_db),
) -> None:
    account = _other_account(db, account_id, admin)
    account.password_hash = auth.hash_password(body.password)
    account.auth_version += 1
    change_log.record(db, "Reset password", "account", account.username)
    db.commit()


@main_only.get("/recovery-email", response_model=RecoveryEmailOut)
def get_recovery_email(
    settings: Settings = Depends(get_settings), db: Session = Depends(get_db)
) -> RecoveryEmailOut:
    current = auth.with_recovery_email(db, settings)
    return RecoveryEmailOut(
        email=current.admin_recovery_email,
        mail_ready=recovery_email_configured(
            current.model_copy(update={"admin_recovery_email": "any"})
        ),
    )


@main_only.put("/recovery-email", status_code=204)
def change_recovery_email(
    body: RecoveryEmailIn,
    request: Request,
    background: BackgroundTasks,
    admin: auth.Admin = Depends(auth.require_admin),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> None:
    _need_secret(settings)
    _check_own_password(request, db, settings, admin, body.current_password)
    current = auth.with_recovery_email(db, settings)
    if body.email == current.admin_recovery_email:
        return
    db.merge(AdminRecoveryEmail(
        id=1, email=body.email, signature=auth.recovery_email_signature(settings, body.email)
    ))
    db.execute(delete(AdminPasswordReset))  # a code already sent to the old address must stop working
    change_log.record(db, "Changed recovery email", "account", auth.BUILT_IN_USERNAME, [
        {"field": "Recovery email", "from": current.admin_recovery_email, "to": body.email}
    ])
    db.commit()
    if recovery_email_configured(current):
        background.add_task(_warn_old_address, current, admin.username)


def _warn_old_address(settings: Settings, username: str) -> None:
    try:
        send_recovery_email_changed(settings, username)
    except AdminRecoveryEmailError as exc:
        logger.error("The old recovery address was not warned: %s", exc)


@main_only.get("/log", response_model=list[ChangeLogOut])
def list_changes(
    username: str | None = None, before: int | None = None, db: Session = Depends(get_db)
) -> list[AdminChangeLog]:
    """Newest first, 100 at a time. `before` is the id of the oldest entry already shown."""
    statement = select(AdminChangeLog).order_by(AdminChangeLog.id.desc()).limit(_LOG_PAGE)
    if username is not None:
        statement = statement.where(AdminChangeLog.username == username)
    if before is not None:
        statement = statement.where(AdminChangeLog.id < before)
    return list(db.scalars(statement))


def _building_out(db: Session, building: Building) -> BuildingAdminOut:
    count = db.scalar(
        select(func.count(BuildingDirectoryRoom.id)).where(
            BuildingDirectoryRoom.building_id == building.id
        )
    ) or 0
    return BuildingAdminOut(
        id=building.id,
        name=building.name,
        spline_object_name=building.spline_object_name,
        description=building.description,
        room_count=count,
    )


@guarded.get("/buildings", response_model=list[BuildingAdminOut])
def list_buildings(db: Session = Depends(get_db)) -> list[BuildingAdminOut]:
    counts = dict(
        db.execute(
            select(
                BuildingDirectoryRoom.building_id,
                func.count(BuildingDirectoryRoom.id),
            ).group_by(BuildingDirectoryRoom.building_id)
        ).all()
    )
    return [
        BuildingAdminOut(
            id=building.id,
            name=building.name,
            spline_object_name=building.spline_object_name,
            description=building.description,
            room_count=counts.get(building.id, 0),
        )
        for building in db.scalars(select(Building).order_by(Building.name))
    ]


@main_only.patch("/buildings/{building_id}", response_model=BuildingAdminOut)
def edit_building(
    building_id: int, body: BuildingPatch, db: Session = Depends(get_db)
) -> BuildingAdminOut:
    building = db.get(Building, building_id)
    if not building:
        _missing("Building")
    data = body.model_dump(exclude_unset=True)
    if "name" in data:
        if not data["name"]:
            raise problem(422, "A building needs a name.", "name")
        clash = db.scalar(
            select(Building.id).where(
                Building.name == data["name"], Building.id != building.id
            )
        )
        if clash:
            raise problem(409, "Another building already has that name.", "name")
        building.name = data["name"]
    if "description" in data:
        building.description = data["description"]
    db.commit()
    return _building_out(db, building)


def _directory_room_out(room: BuildingDirectoryRoom) -> DirectoryRoomAdminOut:
    return DirectoryRoomAdminOut(
        id=room.id,
        building_id=room.building_id,
        building_name=room.building.name,
        name=room.name,
        floor=room.floor,
        sort_order=room.sort_order,
        faculty=[person.name for person in room.faculty],
    )


@guarded.get("/directory/rooms", response_model=list[DirectoryRoomAdminOut])
def list_directory_rooms(
    building_id: int | None = None, db: Session = Depends(get_db)
) -> list[DirectoryRoomAdminOut]:
    statement = (
        select(BuildingDirectoryRoom)
        .options(
            selectinload(BuildingDirectoryRoom.building),
            selectinload(BuildingDirectoryRoom.faculty),
        )
        .join(Building)
    )
    if building_id is not None:
        statement = statement.where(BuildingDirectoryRoom.building_id == building_id)
    rooms = db.scalars(
        statement.order_by(
            Building.name,
            BuildingDirectoryRoom.sort_order,
            BuildingDirectoryRoom.name,
        )
    )
    return [_directory_room_out(room) for room in rooms]


@main_only.post(
    "/directory/rooms", response_model=DirectoryRoomAdminOut, status_code=201
)
def add_directory_room(
    body: DirectoryRoomIn, db: Session = Depends(get_db)
) -> DirectoryRoomAdminOut:
    _check_event_building(db, body.building_id)
    room = BuildingDirectoryRoom(**body.model_dump())
    db.add(room)
    db.commit()
    db.refresh(room)
    return _directory_room_out(room)


@main_only.patch(
    "/directory/rooms/{room_id}", response_model=DirectoryRoomAdminOut
)
def edit_directory_room(
    room_id: int, body: DirectoryRoomPatch, db: Session = Depends(get_db)
) -> DirectoryRoomAdminOut:
    room = db.get(BuildingDirectoryRoom, room_id)
    if not room:
        _missing("Kiosk directory room")
    data = body.model_dump(exclude_unset=True)
    if data.get("building_id") is not None:
        _check_event_building(db, data["building_id"])
    for key, value in data.items():
        if value is not None:
            setattr(room, key, value)
    db.commit()
    db.refresh(room)
    return _directory_room_out(room)


@main_only.delete("/directory/rooms/{room_id}", status_code=204)
def delete_directory_room(room_id: int, db: Session = Depends(get_db)) -> None:
    room = db.get(BuildingDirectoryRoom, room_id)
    if not room:
        _missing("Kiosk directory room")
    db.delete(room)
    db.commit()


def _directory_staff_out(staff: BuildingDirectoryStaff) -> DirectoryStaffAdminOut:
    return DirectoryStaffAdminOut(
        id=staff.id,
        name=staff.name,
        rank=staff.rank,
        position=staff.position,
        email=staff.email,
        avatar=staff.avatar,
        specializations=staff.specializations or [],
        education=staff.education or [],
        sort_order=staff.sort_order,
    )


def _directory_office_out(office: BuildingDirectoryOffice) -> DirectoryOfficeAdminOut:
    return DirectoryOfficeAdminOut(
        id=office.id,
        building_id=office.building_id,
        building_name=office.building.name,
        name=office.name,
        floor=office.floor,
        sort_order=office.sort_order,
        staff=[_directory_staff_out(member) for member in office.staff],
    )


@guarded.get("/directory/offices", response_model=list[DirectoryOfficeAdminOut])
def list_directory_offices(
    building_id: int | None = None, db: Session = Depends(get_db)
) -> list[DirectoryOfficeAdminOut]:
    statement = (
        select(BuildingDirectoryOffice)
        .options(
            selectinload(BuildingDirectoryOffice.building),
            selectinload(BuildingDirectoryOffice.staff),
        )
        .join(Building)
    )
    if building_id is not None:
        statement = statement.where(BuildingDirectoryOffice.building_id == building_id)
    offices = db.scalars(
        statement.order_by(
            Building.name,
            BuildingDirectoryOffice.sort_order,
            BuildingDirectoryOffice.name,
        )
    )
    return [_directory_office_out(office) for office in offices]


def _new_directory_office_id(name: str, building_id: int) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.casefold()).strip("-")
    if not slug:
        raise problem(422, "Enter an office name containing letters or numbers.", "name")
    suffix = f"-{building_id}"
    return f"{slug[:64 - len(suffix)].rstrip('-')}{suffix}"


@guarded.post(
    "/directory/offices", response_model=DirectoryOfficeAdminOut, status_code=201
)
def add_directory_office(
    body: DirectoryOfficeIn, db: Session = Depends(get_db)
) -> DirectoryOfficeAdminOut:
    _check_event_building(db, body.building_id)
    office_id = _new_directory_office_id(body.name, body.building_id)
    if db.get(BuildingDirectoryOffice, office_id):
        raise problem(
            409,
            "An office with this name already exists in this building.",
            "name",
        )
    office = BuildingDirectoryOffice(id=office_id, **body.model_dump())
    db.add(office)
    db.commit()
    db.refresh(office)
    return _directory_office_out(office)


@guarded.patch(
    "/directory/offices/{office_id}", response_model=DirectoryOfficeAdminOut
)
def edit_directory_office(
    office_id: str, body: DirectoryOfficePatch, db: Session = Depends(get_db)
) -> DirectoryOfficeAdminOut:
    office = db.get(BuildingDirectoryOffice, office_id)
    if not office:
        _missing("Kiosk directory office")
    data = body.model_dump(exclude_unset=True)
    if data.get("building_id") is not None:
        _check_event_building(db, data["building_id"])
    for key, value in data.items():
        if value is not None:
            setattr(office, key, value)
    db.commit()
    db.refresh(office)
    return _directory_office_out(office)


@guarded.delete("/directory/offices/{office_id}", status_code=204)
def delete_directory_office(office_id: str, db: Session = Depends(get_db)) -> None:
    office = db.get(BuildingDirectoryOffice, office_id)
    if not office:
        _missing("Kiosk directory office")
    db.delete(office)
    db.commit()


@guarded.post(
    "/directory/offices/{office_id}/staff",
    response_model=DirectoryStaffAdminOut,
    status_code=201,
)
def add_directory_staff(
    office_id: str, body: DirectoryStaffIn, db: Session = Depends(get_db)
) -> DirectoryStaffAdminOut:
    if not db.get(BuildingDirectoryOffice, office_id):
        _missing("Kiosk directory office")
    staff = BuildingDirectoryStaff(office_id=office_id, **body.model_dump())
    db.add(staff)
    db.commit()
    db.refresh(staff)
    return _directory_staff_out(staff)


@guarded.patch("/directory/staff/{staff_id}", response_model=DirectoryStaffAdminOut)
def edit_directory_staff(
    staff_id: int, body: DirectoryStaffPatch, db: Session = Depends(get_db)
) -> DirectoryStaffAdminOut:
    staff = db.get(BuildingDirectoryStaff, staff_id)
    if not staff:
        _missing("Kiosk directory staff member")
    for key, value in body.model_dump(exclude_unset=True).items():
        if value is not None or key in {"rank", "position", "email", "avatar"}:
            setattr(staff, key, value)
    db.commit()
    db.refresh(staff)
    return _directory_staff_out(staff)


@guarded.delete("/directory/staff/{staff_id}", status_code=204)
def delete_directory_staff(staff_id: int, db: Session = Depends(get_db)) -> None:
    staff = db.get(BuildingDirectoryStaff, staff_id)
    if not staff:
        _missing("Kiosk directory staff member")
    db.delete(staff)
    db.commit()


def _check_event_building(db: Session, building_id: int | None) -> Building | None:
    if building_id is None:
        return None
    building = db.get(Building, building_id)
    if not building:
        raise problem(422, "That building no longer exists.", "building_id")
    return building


def _validate_new_event_start(starts_at: datetime) -> None:
    if starts_at.tzinfo is None or starts_at.utcoffset() is None:
        starts_at = starts_at.replace(tzinfo=_MANILA_TZ)
    else:
        starts_at = starts_at.astimezone(_MANILA_TZ)
    if starts_at <= datetime.now(_MANILA_TZ):
        raise problem(422, "Choose a start date and time in the future.", "starts_at")


def _event_out(event: CampusEvent) -> EventAdminOut:
    return EventAdminOut(
        id=event.id,
        title=event.title,
        category=event.category,
        description=event.description,
        location_text=event.venue_label,
        starts_at=event.starts_at,
        ends_at=event.ends_at,
        building_id=event.building_id,
        building_name=event.building.name if event.building else None,
        organizer=event.organizer,
        status=event.status,
        is_published=event.is_published,
    )


def _event_values(body: EventIn) -> dict:
    values = body.model_dump()
    values["venue_label"] = values.pop("location_text") or "Campus Venue TBA"
    return values


def _editable_event(db: Session, event_id: int) -> CampusEvent:
    event = db.get(CampusEvent, event_id)
    if not event or event.source != "local":
        _missing("Local event")
    return event


def _google_event_id(event_id: str, settings: Settings) -> str:
    prefix = "gcal-"
    if not event_id.startswith(prefix) or len(event_id) <= len(prefix):
        _missing("Google Calendar event")
    if settings.events_source != "google_calendar":
        raise problem(409, "Google Calendar is not the active event source.")
    return event_id[len(prefix):]


@guarded.get("/events", response_model=list[EventAdminOut])
def list_events(db: Session = Depends(get_db)) -> list[EventAdminOut]:
    statement = (
        select(CampusEvent)
        .options(selectinload(CampusEvent.building))
        .where(CampusEvent.source == "local")
        .order_by(CampusEvent.starts_at.desc())
        .limit(300)
    )
    return [_event_out(event) for event in db.scalars(statement)]


@guarded.post("/events", response_model=EventAdminOut, status_code=201)
def add_event(body: EventIn, db: Session = Depends(get_db)) -> EventAdminOut:
    _validate_new_event_start(body.starts_at)
    _check_event_building(db, body.building_id)
    event = CampusEvent(**_event_values(body), source="local")
    db.add(event)
    db.commit()
    db.refresh(event)
    return _event_out(event)


@guarded.put("/events/{event_id}", response_model=EventAdminOut)
def edit_event(
    event_id: int, body: EventIn, db: Session = Depends(get_db)
) -> EventAdminOut:
    event = _editable_event(db, event_id)
    _check_event_building(db, body.building_id)
    for key, value in _event_values(body).items():
        setattr(event, key, value)
    db.commit()
    db.refresh(event)
    return _event_out(event)


@guarded.delete("/events/{event_id}", status_code=204)
def delete_event(event_id: int, db: Session = Depends(get_db)) -> None:
    event = _editable_event(db, event_id)
    db.delete(event)
    db.commit()


def _google_changes(body: EventIn) -> list[dict[str, str]]:
    """The values sent. The old ones are only in Google Calendar."""
    values = {
        "Starts": body.starts_at.strftime("%b %d, %Y %I:%M %p"),
        "Ends": body.ends_at.strftime("%b %d, %Y %I:%M %p") if body.ends_at else "",
        "Place": body.location_text or "",
        "Details": body.description or "",
    }
    return [{"field": field, "from": "", "to": value} for field, value in values.items() if value]


@guarded.post("/events/google-calendar", status_code=201)
def add_google_calendar_event(
    body: EventIn,
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> None:
    _validate_new_event_start(body.starts_at)
    building = _check_event_building(db, body.building_id)
    if building:
        location = body.location_text or ""
        if building.name.casefold() not in location.casefold():
            location = f"{location}, {building.name}" if location else building.name
        if len(location) > 160:
            raise problem(
                422,
                "The room and building location must be 160 characters or fewer.",
                "location_text",
            )
        body = body.model_copy(update={"location_text": location})
    change_log.record(db, "Added", "Google Calendar event", body.title, _google_changes(body))
    db.flush()  # a log that cannot be written must stop the change; Google cannot be rolled back
    try:
        google_calendar.create_event(settings, body)
    except GoogleCalendarWriteError as exc:
        raise problem(exc.status_code, str(exc)) from exc
    db.commit()
    events_provider.invalidate_events_cache("google_calendar")


@guarded.put("/events/google-calendar/{event_id}", status_code=204)
def edit_google_calendar_event(
    event_id: str,
    body: EventIn,
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> None:
    google_id = _google_event_id(event_id, settings)
    change_log.record(db, "Edited", "Google Calendar event", body.title, _google_changes(body))
    db.flush()
    try:
        google_calendar.update_event(settings, google_id, body)
    except GoogleCalendarWriteError as exc:
        raise problem(exc.status_code, str(exc)) from exc
    db.commit()
    events_provider.invalidate_events_cache("google_calendar")


@guarded.delete("/events/google-calendar/{event_id}", status_code=204)
def delete_google_calendar_event(
    event_id: str,
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
) -> None:
    google_id = _google_event_id(event_id, settings)
    # shortcut: only the id is known here; read the event from Google first to log its title.
    change_log.record(db, "Deleted", "Google Calendar event", f"ID {google_id}")
    db.flush()
    try:
        google_calendar.delete_event(settings, google_id)
    except GoogleCalendarWriteError as exc:
        raise problem(exc.status_code, str(exc)) from exc
    db.commit()
    events_provider.invalidate_events_cache("google_calendar")


router.include_router(guarded)
router.include_router(main_only)
