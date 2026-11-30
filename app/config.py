"""Central configuration. Values come from environment variables or a .env file."""
from functools import lru_cache
from typing import Literal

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
    # Origins allowed to call the API from a browser (e.g. VS Code Live Server).
    cors_origins: list[str] = ["http://127.0.0.1:5500", "http://localhost:5500"]


@lru_cache
def get_settings() -> Settings:
    """Cached so the .env file is only parsed once."""
    return Settings()
