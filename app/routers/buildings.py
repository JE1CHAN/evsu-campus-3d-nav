"""Building endpoints used by the 3D map.

GET /api/buildings                       list all (also powers the accessible building menu)
GET /api/buildings/by-object/{name}      lookup by 3D object name (.glb)  <- the 3D click uses this
GET /api/buildings/{id}                  lookup by database id
"""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import Select, select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.models.entities import Building, BuildingDirectoryOffice, Room
from app.schemas.campus import BuildingDetail, BuildingSummary

router = APIRouter(prefix="/buildings", tags=["buildings"])


def _detail_query() -> Select:
    # Load all detail collections separately to avoid N+1 queries.
    return select(Building).options(
        selectinload(Building.rooms).selectinload(Room.faculty),
        selectinload(Building.directory_rooms),
        selectinload(Building.directory_offices).selectinload(
            BuildingDirectoryOffice.staff
        ),
    )


@router.get("", response_model=list[BuildingSummary])
def list_buildings(db: Session = Depends(get_db)):
    return db.scalars(select(Building).order_by(Building.name)).all()


# NOTE: declared BEFORE "/{building_id}" so "by-object" is never parsed as an id.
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
