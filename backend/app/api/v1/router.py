from fastapi import APIRouter

from app.api.v1 import auth, dashboard, parts, public, sync

api_router = APIRouter()
api_router.include_router(public.router)
api_router.include_router(auth.router)
api_router.include_router(sync.router)
api_router.include_router(parts.router)
api_router.include_router(dashboard.router)
