from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    DATABASE_URL: str = "sqlite:///./route53.db"

    @field_validator("DATABASE_URL")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        """Use the psycopg driver for Postgres URLs (e.g. Neon)."""
        if value.startswith("postgres://"):
            return "postgresql+psycopg://" + value[len("postgres://") :]
        if value.startswith("postgresql://"):
            return "postgresql+psycopg://" + value[len("postgresql://") :]
        return value
    SESSION_TTL_HOURS: int = 168
    SESSION_SHORT_TTL_HOURS: int = 12
    SEED_DEMO: bool = True
    DEMO_PASSWORD: str = "Route53Demo!23"
    COOKIE_SECURE: bool = False


settings = Settings()
