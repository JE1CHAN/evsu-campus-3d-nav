import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy.exc import SQLAlchemyError
from starlette.middleware.base import RequestResponseEndpoint

from app.config import get_settings
from app.routers import admin, buildings, chat, events, faqs, search, services

logger = logging.getLogger(__name__)
settings = get_settings()
TRENDING_REFRESH_INTERVAL_SECONDS = 5 * 60


async def _refresh_trending_faqs() -> None:
    from app.ml.trending import run_from_database

    loop = asyncio.get_running_loop()
    while True:
        started_at = loop.time()
        try:
            await asyncio.to_thread(
                run_from_database,
                days=30,
                n_clusters=5,
                top_n=5,
            )
        except (SQLAlchemyError, ValueError):
            logger.exception("Could not refresh trending FAQs")
        await asyncio.sleep(
            max(0, TRENDING_REFRESH_INTERVAL_SECONDS - (loop.time() - started_at))
        )


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    trending_task = asyncio.create_task(_refresh_trending_faqs())
    try:
        yield
    finally:
        trending_task.cancel()
        try:
            await trending_task
        except asyncio.CancelledError:
            pass


app = FastAPI(
    title="EVSU-OC 3D Campus Navigator API",
    version="0.1.0",
    description="Campus data, RAG chatbot, and ML-driven trending FAQs.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Content-Type"],
    allow_credentials=True,
)


@app.middleware("http")
async def add_security_headers(
    request: Request, call_next: RequestResponseEndpoint
) -> Response:
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=()"
    return response


app.include_router(chat.router, prefix="/api", tags=["chat"])
app.include_router(buildings.router, prefix="/api")
app.include_router(admin.router, prefix="/api")
app.include_router(events.router, prefix="/api")
app.include_router(services.router, prefix="/api")
app.include_router(faqs.router, prefix="/api")
app.include_router(search.router, prefix="/api")


@app.get("/api/health", tags=["meta"])
def health() -> dict[str, str]:
    return {"status": "ok"}


FRONTEND_DIR = Path(__file__).resolve().parent.parent / "frontend"
app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")
