from fastapi import HTTPException, status

from backend.db.models import User


def get_user_roles(user_obj: User | None) -> set[str]:
    roles: set[str] = set()
    if not user_obj:
        return roles
    for role in user_obj.roles:
        if role and role.name:
            roles.add(role.name.strip().lower())
    return roles


def check_roles(user_obj: User | None, required_roles: set[str] | list[str] | tuple[str, ...]) -> bool:
    normalized_required = {role.strip().lower() for role in required_roles if role and role.strip()}
    if not normalized_required:
        return True
    return bool(get_user_roles(user_obj) & normalized_required)


def require_roles(
    user_obj: User | None,
    required_roles: set[str] | list[str] | tuple[str, ...],
    detail: str = "Fehlende Berechtigung.",
) -> None:
    if not check_roles(user_obj, required_roles):
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail)

