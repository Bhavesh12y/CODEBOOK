from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router
from app.config import get_settings
from app.dependencies import kernel_router
from app.security import LocalAccessMiddleware


settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    yield
    # Kill compiled programs and Python workers so nothing is orphaned.
    kernel_router.shutdown()


app = FastAPI(
    title="CodeBook API",
    version="1.1.0",
    description="Local multi-language notebook execution and persistence API.",
    lifespan=lifespan,
)

# The desktop app loads the UI from file:// (Origin "null").  "null" is only
# trusted when a per-launch token is enforced, because sandboxed iframes on
# any website also send Origin "null".
cors_origins = settings.allowed_origins + (["null"] if settings.auth_token else [])

# Starlette runs the *last added* middleware first: CORS must wrap the access
# check so preflight responses carry CORS headers.
app.add_middleware(LocalAccessMiddleware, token=settings.auth_token, allowed_origins=settings.allowed_origins)
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)
