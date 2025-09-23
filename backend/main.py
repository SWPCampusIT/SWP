import os
from typing import List
from fastapi import FastAPI
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware

from sqlalchemy import create_engine, Column, Integer, String
from sqlalchemy.orm import sessionmaker, declarative_base

# Load env (simple way without python-dotenv)
DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://avnadmin:AVNS_ASInpfsuht6O-LSGyLJ@camput-it-swp-projekt.j.aivencloud.com:23676/mydb?sslmode=require")
ALLOWED_ORIGIN = os.getenv("ALLOWED_ORIGIN", "http://localhost:3000")

# SQLAlchemy setup
engine = create_engine(DATABASE_URL)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

# Example model
class Item(Base):
    __tablename__ = "items"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)

# Create tables if they do not exist
Base.metadata.create_all(bind=engine)

# Pydantic schemas
class ItemIn(BaseModel):
    name: str

class ItemOut(BaseModel):
    id: int
    name: str

app = FastAPI()

# CORS to allow Next.js dev origin
app.add_middleware(
    CORSMiddleware,
    allow_origins=[ALLOWED_ORIGIN],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/health")
def health():
    return {"status": "ok"}

@app.get("/items", response_model=List[ItemOut])
def list_items():
    db = SessionLocal()
    try:
        return db.query(Item).all()
    finally:
        db.close()

@app.post("/items", response_model=ItemOut)
def create_item(payload: ItemIn):
    db = SessionLocal()
    try:
        item = Item(name=payload.name)
        db.add(item)
        db.commit()
        db.refresh(item)
        return item
    finally:
        db.close()
