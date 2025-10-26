from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from backend.db.session import get_async_session

router = APIRouter()


@router.get("/stats")
async def get_stats(db: AsyncSession = Depends(get_async_session)):
    rooms_result = await db.execute(text("SELECT COUNT(*) FROM raeume"))
    rooms = rooms_result.scalar() or 0

    users_result = await db.execute(text("SELECT COUNT(*) FROM benutzer"))
    users = users_result.scalar() or 0

    # Placeholder/statics as in prompt and frontend
    satisfaction = 98
    availability = "24/7"

    return {
        "rooms": rooms,
        "users": users,
        "satisfaction": satisfaction,
        "availability": availability,
    }
