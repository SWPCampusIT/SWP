from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from backend.db.session import get_session
from backend.db.models import Room
from backend.app.models import RoomOut, RoomListResponse

router = APIRouter()


@router.get("/", response_model=RoomListResponse)
def list_rooms(
    building: str | None = Query(default=None, description="Filter nach Gebäude, z.B. 'A'"),
    floor: int | None = Query(default=None, description="Filter nach Etage"),
    has_beamer: bool | None = Query(default=None),
    has_hybrid: bool | None = Query(default=None),
    db: Session = Depends(get_session),
):
    query = db.query(Room)

    if building:
        query = query.filter(Room.building_code == building.upper())
    if floor is not None:
        query = query.filter(Room.floor == floor)
    if has_beamer is not None:
        query = query.filter(Room.has_beamer == has_beamer)
    if has_hybrid is not None:
        query = query.filter(Room.has_hybrid == has_hybrid)

    rooms = query.order_by(Room.building_code, Room.floor, Room.room_number).all()
    return RoomListResponse(rooms=[RoomOut.model_validate(room, from_attributes=True) for room in rooms])


@router.get("/{code}", response_model=RoomOut)
def get_room(code: str, db: Session = Depends(get_session)):
    room = db.query(Room).filter(Room.code == code).first()
    if not room:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Raum wurde nicht gefunden.")
    return RoomOut.model_validate(room, from_attributes=True)
