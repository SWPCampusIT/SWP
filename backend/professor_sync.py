import logging
from dataclasses import dataclass
from typing import Iterable, List

import requests
from bs4 import BeautifulSoup
from bs4.element import Tag
from sqlalchemy.orm import Session

from .models import ProfessorValidation

SCRAPE_URL = "https://www.hochschule-bochum.de/fbe/team/alle-personen/"
REQUEST_TIMEOUT = 15  # seconds
_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/127.0.0.0 Safari/537.36"
)

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class ProfessorRecord:
    email: str
    full_name: str
    title: str | None
    source_url: str


def sync_professor_table(db: Session) -> List[ProfessorValidation]:
    """
    Aktualisiert die Tabelle `prof_validierung` mit den neuesten Professor:inneneinträgen
    von der Hochschulseite. Bestehende Einträge werden komplett ersetzt, damit
    veraltete Datensätze entfernt werden.
    """
    records = list(fetch_professor_records())
    if not records:
        raise RuntimeError("Konnte keine Professoren-Daten von der Hochschulseite auslesen.")

    logger.info("Aktualisiere prof_validierung mit %s Einträgen", len(records))
    db.query(ProfessorValidation).delete(synchronize_session=False)
    for record in records:
        db.add(
            ProfessorValidation(
                email=record.email,
                full_name=record.full_name,
                title=record.title,
                source_url=record.source_url,
            )
        )
    db.commit()

    return db.query(ProfessorValidation).all()


def fetch_professor_records() -> Iterable[ProfessorRecord]:
    response = requests.get(
        SCRAPE_URL,
        timeout=REQUEST_TIMEOUT,
        headers={"User-Agent": _USER_AGENT},
    )
    response.raise_for_status()
    response.encoding = "utf-8"

    soup = BeautifulSoup(response.text, "html.parser")
    for mail_link in soup.select("a[data-mailto-token]"):
        email = _extract_email_from_link(mail_link)
        if not email or not email.endswith("@hs-bochum.de"):
            # Nur Hochschulaccounts berücksichtigen.
            continue

        container = _find_person_container(mail_link)
        text_source = container.get_text(" ", strip=True) if container else mail_link.get_text(" ", strip=True)
        full_name, academic_title, name_block = _extract_person_details(container)

        text_for_filter = " ".join(part for part in (name_block, text_source) if part).lower()
        if "prof" not in text_for_filter:
            # Es handelt sich vermutlich nicht um einen Professur-Eintrag.
            continue

        if not full_name:
            local_part = email.split("@", 1)[0]
            full_name = local_part.replace(".", " ").title()

        title_source = name_block or text_source
        title = academic_title or _extract_title(title_source or "")
        yield ProfessorRecord(
            email=email,
            full_name=full_name,
            title=title,
            source_url=SCRAPE_URL,
        )


def _extract_email_from_link(link: Tag) -> str | None:
    raw_text = link.get_text("", strip=True)
    if not raw_text:
        return None

    replacements = {
        "(at)": "@",
        "[at]": "@",
        "{at}": "@",
        "(punkt)": ".",
        "[punkt]": ".",
        "{punkt}": ".",
        "(dot)": ".",
        "[dot]": ".",
        "{dot}": ".",
    }
    cleaned = raw_text
    for needle, repl in replacements.items():
        cleaned = cleaned.replace(needle, repl)

    cleaned = cleaned.replace("\u200b", "").replace("\xad", "")
    cleaned = cleaned.replace(" ", "").replace("\t", "")
    cleaned = cleaned.strip().lower()
    if "@" not in cleaned:
        return None
    return cleaned


def _find_person_container(element: Tag) -> Tag | None:
    for parent in element.parents:
        if not isinstance(parent, Tag):
            continue
        classes = parent.get("class") or []
        if "person-list__item" in classes or "c-person" in classes or "person-entry" in classes:
            return parent
    return element.parent if isinstance(element.parent, Tag) else None


def _extract_person_details(container: Tag | None) -> tuple[str | None, str | None, str | None]:
    if not container:
        return None, None, None

    title_container = container.select_one(".person-list__item-title")
    if title_container:
        raw_text = title_container.get_text(" ", strip=True)
    else:
        raw_text = container.get_text(" ", strip=True)

    parts = [part.strip() for part in raw_text.replace("\n", " ").split(",") if part.strip()]
    if len(parts) >= 2:
        last_name, first_name, *rest = parts
        full_name = f"{first_name} {last_name}".strip()
        academic_title = ", ".join(rest) if rest else None
    elif parts:
        full_name = parts[0]
        academic_title = None
    else:
        full_name = None
        academic_title = None

    return full_name, academic_title, raw_text or None


def _extract_title(text: str) -> str | None:
    lowered = text.lower()
    start = lowered.find("prof")
    if start == -1:
        return None

    end_markers = [",", "\n", "+49", "@", " raum", " standort", " campus"]
    end_positions = [lowered.find(marker, start) for marker in end_markers if lowered.find(marker, start) != -1]
    end = min(end_positions) if end_positions else len(text)

    candidate = text[start:end].strip(" ,;-")
    return candidate or None
