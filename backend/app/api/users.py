from fastapi import APIRouter, Depends, status

from app.schemas.user import UserInDB, UserPublic
from app.security.auth import get_current_user

router = APIRouter(prefix="/api/v1/users", tags=["users"])


@router.get(
    "/me",
    response_model=UserPublic,
    status_code=status.HTTP_200_OK,
    summary="Get the currently authenticated user",
)
async def read_current_user(current_user: UserInDB = Depends(get_current_user)) -> UserPublic:
    """
    Return the authenticated user's public profile.

    Requires a valid Bearer JWT access token in the Authorization header.
    """
    return UserPublic(
        id=current_user.id,
        email=current_user.email,
        notifications_enabled=current_user.notifications_enabled,
        created_at=current_user.created_at,
        updated_at=current_user.updated_at,
    )