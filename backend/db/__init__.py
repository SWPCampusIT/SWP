#__init__.py markiert den gesamten Ordner: "db" als ein Paket
# , damit man einfache imports machen kann. from backend.db import models..
# Ansonsten muesste man from ..backend.db.models import models machen

from .session import Base, engine, get_session
from . import models

__all__ = ["Base", "engine", "get_session", "models"]

