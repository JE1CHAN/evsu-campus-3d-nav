"""GET /api/faqs/trending — reads the table the ML job fills (see app/ml/trending.py)."""
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.entities import TrendingFAQ
from app.schemas.campus import TrendingFAQOut

router = APIRouter(prefix="/faqs", tags=["faqs"])


@router.get("/trending", response_model=list[TrendingFAQOut])
def trending_faqs(limit: int = Query(5, ge=1, le=20), db: Session = Depends(get_db)):
    stmt = select(TrendingFAQ).order_by(TrendingFAQ.frequency_count.desc()).limit(limit)
    return db.scalars(stmt).all()
