"""Building endpoints used by the 3D map.

GET /api/buildings                       list all (also powers the accessible building menu)
GET /api/buildings/offices               every office inside the buildings (the Offices list)
GET /api/buildings/by-object/{name}      lookup by 3D object name (.glb)  <- the 3D click uses this
GET /api/buildings/{id}                  lookup by database id
"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import Select, select
from sqlalchemy.orm import Session, contains_eager, selectinload

from app.database import get_db
from app.models.entities import Building, BuildingDirectoryOffice, BuildingDirectoryRoom
from app.schemas.campus import BuildingDetail, BuildingSummary, OfficeListItem

router = APIRouter(prefix="/buildings", tags=["buildings"])


def _detail_query() -> Select:
    # Load all detail collections separately to avoid N+1 queries.
    return select(Building).options(
        selectinload(Building.directory_rooms).selectinload(BuildingDirectoryRoom.faculty),
        selectinload(Building.directory_offices).selectinload(
            BuildingDirectoryOffice.staff
        ),
    )


@router.get("", response_model=list[BuildingSummary])
def list_buildings(db: Session = Depends(get_db)):
    return db.scalars(select(Building).order_by(Building.name)).all()


# NOTE: the next two are declared BEFORE "/{building_id}" so their paths are never parsed as an id.
@router.get("/offices", response_model=list[OfficeListItem])
def list_offices(db: Session = Depends(get_db)):
    return db.scalars(
        select(BuildingDirectoryOffice)
        .join(BuildingDirectoryOffice.building)
        .options(contains_eager(BuildingDirectoryOffice.building))
        .where(Building.spline_object_name.is_not(None))   # the list opens the office on the map
        .order_by(BuildingDirectoryOffice.name)
    ).all()


@router.get("/by-object/{object_name}", response_model=BuildingDetail)
def get_building_by_object(object_name: str, db: Session = Depends(get_db)):
    building = db.scalars(
        _detail_query().where(Building.spline_object_name == object_name)
    ).first()
    if building is None:
        raise HTTPException(status_code=404, detail=f"No building mapped to '{object_name}'")
    return building


@router.get("/{building_id}", response_model=BuildingDetail)
def get_building(building_id: int, db: Session = Depends(get_db)):
    building = db.scalars(_detail_query().where(Building.id == building_id)).first()
    if building is None:
        raise HTTPException(status_code=404, detail="Building not found")
    return building
