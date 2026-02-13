from fastapi import APIRouter, Depends, HTTPException, status

from app.repositories.profile_repository import get_profile_by_user_id
from app.schemas.scholarship import ScholarshipPublic
from app.schemas.user import UserInDB
from app.security.auth import get_current_user
from app.services.matching_service import match_scholarships_for_profile

router = APIRouter(prefix="/api/v1/matching", tags=["matching"])


@router.post(
    "/run",
    response_model=list[ScholarshipPublic],
    status_code=status.HTTP_200_OK,
    summary="Run scholarship matching for the current user",
)
async def run_matching(
    current_user: UserInDB = Depends(get_current_user),
) -> list[ScholarshipPublic]:
    """
    Run the Sprint 2 matching engine for the authenticated user.

    Behavior:
    - Requires a valid JWT (current user).
    - Attempts to load the user's saved eligibility profile.
    - If no profile exists yet, returns an empty list (no matches) instead of an error.
    - Applies current-year, active, and eligibility rules and returns matched scholarships.
    """
    profile = await get_profile_by_user_id(current_user.id)
    if profile is None:
        # Gracefully handle users who have not created a profile yet by
        # returning an empty list of matches instead of an error response.
        return []

    matches = await match_scholarships_for_profile(profile)
    return matches