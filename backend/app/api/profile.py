from fastapi import APIRouter, Depends, HTTPException, status

from app.repositories.profile_repository import (
    get_profile_by_user_id,
    upsert_profile_for_user,
)
from app.repositories.saved_profile_repository import (
    create_saved_profile_for_user,
    list_saved_profiles_for_user,
    update_saved_profile_for_user,
)
from app.schemas.profile import (
    ProfileCreate,
    ProfilePublic,
    SavedProfileCreate,
    SavedProfilePublic,
)
from app.schemas.user import UserInDB
from app.security.auth import get_current_user

router = APIRouter(prefix="/api/v1/profile", tags=["profile"])


@router.get(
    "/me",
    response_model=ProfilePublic,
    status_code=status.HTTP_200_OK,
    summary="Get the current user's eligibility profile",
)
async def get_my_profile(
    current_user: UserInDB = Depends(get_current_user),
) -> ProfilePublic:
    """
    Return the authenticated user's eligibility profile, if it exists.

    If no profile has been created yet for this user, return 404.
    """
    profile = await get_profile_by_user_id(current_user.id)
    if profile is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Profile not found for current user.",
        )

    return ProfilePublic(
        id=profile.id,
        user_id=profile.user_id,
        age=profile.age,
        citizenship=profile.citizenship,
        income_range=profile.income_range,
        region=profile.region,
        intended_major=profile.intended_major,
        created_at=profile.created_at,
        updated_at=profile.updated_at,
    )


@router.put(
    "/me",
    response_model=ProfilePublic,
    status_code=status.HTTP_200_OK,
    summary="Create or update the current user's eligibility profile",
)
async def upsert_my_profile(
    payload: ProfileCreate,
    current_user: UserInDB = Depends(get_current_user),
) -> ProfilePublic:
    """
    Create or update the authenticated user's eligibility profile.

    This endpoint is idempotent and will upsert the profile for the current user.
    """
    profile = await upsert_profile_for_user(
        user_id=current_user.id,
        age=payload.age,
        citizenship=payload.citizenship,
        income_range=payload.income_range,
        region=payload.region,
        intended_major=payload.intended_major,
    )

    return ProfilePublic(
        id=profile.id,
        user_id=profile.user_id,
        age=profile.age,
        citizenship=profile.citizenship,
        income_range=profile.income_range,
        region=profile.region,
        intended_major=profile.intended_major,
        created_at=profile.created_at,
        updated_at=profile.updated_at,
    )


@router.get(
    "/saved",
    response_model=list[SavedProfilePublic],
    status_code=status.HTTP_200_OK,
    summary="List all named saved eligibility profiles for the current user",
)
async def list_my_saved_profiles(
    current_user: UserInDB = Depends(get_current_user),
) -> list[SavedProfilePublic]:
    """
    Return all named saved eligibility profile snapshots for the authenticated user.

    These are read-only snapshots that can be selected from the UI and loaded
    back into the main eligibility form.
    """
    saved = await list_saved_profiles_for_user(current_user.id)
    return [
        SavedProfilePublic(
            id=item.id,
            user_id=item.user_id,
            name=item.name,
            age=item.age,
            citizenship=item.citizenship,
            income_range=item.income_range,
            region=item.region,
            intended_major=item.intended_major,
            created_at=item.created_at,
            updated_at=item.updated_at,
        )
        for item in saved
    ]


@router.post(
    "/saved",
    response_model=SavedProfilePublic,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new named saved eligibility profile for the current user",
)
async def create_my_saved_profile(
    payload: SavedProfileCreate,
    current_user: UserInDB = Depends(get_current_user),
) -> SavedProfilePublic:
    """
    Create a new named saved profile snapshot for the authenticated user.

    This stores the provided eligibility inputs under a display name so that
    the user can quickly reload them later from the frontend dropdown.
    """
    saved = await create_saved_profile_for_user(
        user_id=current_user.id,
        name=payload.name,
        age=payload.age,
        citizenship=payload.citizenship,
        income_range=payload.income_range,
        region=payload.region,
        intended_major=payload.intended_major,
    )

    return SavedProfilePublic(
        id=saved.id,
        user_id=saved.user_id,
        name=saved.name,
        age=saved.age,
        citizenship=saved.citizenship,
        income_range=saved.income_range,
        region=saved.region,
        intended_major=saved.intended_major,
        created_at=saved.created_at,
        updated_at=saved.updated_at,
    )


@router.patch(
    "/saved/{saved_profile_id}",
    response_model=SavedProfilePublic,
    status_code=status.HTTP_200_OK,
    summary="Update an existing named saved eligibility profile for the current user",
)
async def update_my_saved_profile(
    saved_profile_id: str,
    payload: SavedProfileCreate,
    current_user: UserInDB = Depends(get_current_user),
) -> SavedProfilePublic:
    """
    Update an existing named saved profile snapshot for the authenticated user.

    Only the provided fields will be updated; unspecified fields will remain
    unchanged in the stored document. The operation is restricted to the
    current user's saved profiles.
    """
    try:
        saved = await update_saved_profile_for_user(
            user_id=current_user.id,
            saved_profile_id=saved_profile_id,
            name=payload.name,
            age=payload.age,
            citizenship=payload.citizenship,
            income_range=payload.income_range,
            region=payload.region,
            intended_major=payload.intended_major,
        )
    except RuntimeError as exc:
        # Surface not-found and id errors as 404 for the client.
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc

    return SavedProfilePublic(
        id=saved.id,
        user_id=saved.user_id,
        name=saved.name,
        age=saved.age,
        citizenship=saved.citizenship,
        income_range=saved.income_range,
        region=saved.region,
        intended_major=saved.intended_major,
        created_at=saved.created_at,
        updated_at=saved.updated_at,
    )