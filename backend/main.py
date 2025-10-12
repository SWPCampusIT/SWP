from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

#from .config import ALLOWED_ORIGIN
from .database import Base, engine
from .routers import auth_router

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    #allow_origins=[ALLOWED_ORIGIN],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
def on_startup():
    Base.metadata.create_all(bind=engine)

app.include_router(auth_router)

@app.get("/health")
def health():
    return {"status": "ok"}
