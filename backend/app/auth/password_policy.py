import os
import re
from pathlib import Path

from dotenv import load_dotenv

PASSWORD_MIN_LENGTH = 8
_UPPERCASE_PATTERN = re.compile(r"[A-Z]")
_LOWERCASE_PATTERN = re.compile(r"[a-z]")
_DIGIT_PATTERN = re.compile(r"\d")
_SPECIAL_PATTERN = re.compile(r"[^\w\s]")

_ENV_PATH = Path(__file__).resolve().parents[2] / ".env"
if _ENV_PATH.exists():
    load_dotenv(_ENV_PATH)

PASSWORD_POLICY_ENABLED = os.getenv("PASSWORD_POLICY_ENABLED", "true").lower() == "true"


def validate_password_strength(value: str) -> str:
    password = value or ""

    if not PASSWORD_POLICY_ENABLED:
        return password

    if len(password) < PASSWORD_MIN_LENGTH:
        raise ValueError(f"Passwort muss mindestens {PASSWORD_MIN_LENGTH} Zeichen lang sein.")
    if not _UPPERCASE_PATTERN.search(password):
        raise ValueError("Passwort muss mindestens einen Grossbuchstaben enthalten.")
    if not _LOWERCASE_PATTERN.search(password):
        raise ValueError("Passwort muss mindestens einen Kleinbuchstaben enthalten.")
    if not _DIGIT_PATTERN.search(password):
        raise ValueError("Passwort muss mindestens eine Ziffer enthalten.")
    if not _SPECIAL_PATTERN.search(password):
        raise ValueError("Passwort muss mindestens ein Sonderzeichen enthalten.")
    return password
