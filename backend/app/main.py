import os
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.db.session import Base, engine, SessionLocal
from backend.db import models  # noqa: F401  # ensure models are imported
from .auth.router import router as auth_router
from .rooms.router import router as rooms_router, ensure_required_buildings_exist
from .bookings.router import router as bookings_router
from .stats.router import router as stats_router

_ENV_PATH = Path(__file__).resolve().parents[2] / ".env"
if _ENV_PATH.exists():
    load_dotenv(_ENV_PATH)

ALLOWED_ORIGIN = os.getenv("ALLOWED_ORIGIN", "http://localhost:3000")

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=[ALLOWED_ORIGIN],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router, prefix="/auth", tags=["auth"])
app.include_router(rooms_router, prefix="/rooms", tags=["rooms"])
app.include_router(bookings_router, prefix="/bookings", tags=["bookings"])
app.include_router(stats_router, prefix="/stats", tags=["stats"])

@app.on_event("startup")
def on_startup() -> None:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        ensure_required_buildings_exist(db)
    finally:
        db.close()

@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
