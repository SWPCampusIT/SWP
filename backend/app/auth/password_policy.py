import re

PASSWORD_MIN_LENGTH = 8
_UPPERCASE_PATTERN = re.compile(r"[A-Z]")
_LOWERCASE_PATTERN = re.compile(r"[a-z]")
_DIGIT_PATTERN = re.compile(r"\d")
_SPECIAL_PATTERN = re.compile(r"[^\w\s]")


def validate_password_strength(value: str) -> str:
    password = value or ""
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

