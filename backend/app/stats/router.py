from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.db.models import Room, User
from backend.db.session import get_session

router = APIRouter()


@router.get("/")
def get_stats(db: Session = Depends(get_session)) -> dict[str, int | str]:
    available_rooms = (
        db.query(func.count(Room.room_id))
        .filter(Room.status == "buchbar")
        .scalar()
        or 0
    )
    active_users = (
        db.query(func.count(User.id))
        .filter(User.is_active.is_(True))
        .filter(User.is_banned.is_(False))
        .scalar()
        or 0
    )

    return {
        "rooms": available_rooms,
        "users": active_users,
        "satisfaction": 100,
        "availability": "24/7",
    }

