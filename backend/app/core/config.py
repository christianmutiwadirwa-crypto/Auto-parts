from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Auto-Spares API"
    api_v1_prefix: str = "/api/v1"

    database_url: str = "sqlite+aiosqlite:///./autospares.db"

    secret_key: str = "dev-secret-key-change-in-production-min-32-chars"
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 720
    refresh_token_expire_days: int = 30

    shop_name: str = "ZimDrive Auto Spares"
    shop_city: str = "Mutare, Zimbabwe"
    shop_address: str = "Herbert Chitepo Street, Mutare"
    shop_whatsapp_phone: str = "263770000000"
    show_public_prices: bool = True

    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    auto_seed_demo: bool = True

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
