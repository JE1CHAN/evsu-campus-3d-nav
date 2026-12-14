"""Central configuration. Values come from environment variables or a .env file."""
from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = (
        "mysql+pymysql://root:password@localhost:3306/evsu_navigator?charset=utf8mb4"
    )
    # Which brain answers /api/chat:
    #   "mock"   = rule-based answers from the database (no API key, no internet needed)
    #   "gemini" = Google Gemini (needs GEMINI_API_KEY in .env, read on the server only)
    chat_provider: Literal["mock", "gemini"] = "mock"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash"
    # Admin page (/admin). Empty keeps the admin API switched off.
    admin_password: str = ""
    admin_secret: str = ""
    admin_session_hours: int = Field(default=8, ge=1, le=168)
    events_source: Literal["local", "google_calendar", "ical"] = "local"
    saso_calendar_confirmed: bool = False
    google_calendar_id: str = ""
    google_calendar_api_key: str = ""
    google_service_account_file: str = ""
    saso_ical_url: str = ""
    events_cache_ttl_seconds: int = Field(default=300, ge=0)
    # Origins allowed to call the API from a browser (e.g. VS Code Live Server).
    cors_origins: list[str] = ["http://127.0.0.1:5500", "http://localhost:5500"]


@lru_cache
def get_settings() -> Settings:
    """Cached so the .env file is only parsed once."""
    return Settings()
