from fastapi import APIRouter, Depends, status

from app.repositories.scholarship_repository import (
    list_all_scholarships_ordered_by_award_amount,
)
from app.schemas.scholarship import ScholarshipPublic
from app.schemas.user import UserInDB
from app.security.auth import get_current_user


router = APIRouter(prefix="/api/v1/scholarships", tags=["scholarships"])


@router.get(
    "/",
    response_model=list[ScholarshipPublic],
    status_code=status.HTTP_200_OK,
    summary="List all scholarships ordered by award amount (desc)",
)
async def list_scholarships(
    current_user: UserInDB = Depends(get_current_user),
) -> list[ScholarshipPublic]:
    """
    Return all scholarships ordered by award_amount descending.

    This endpoint is intended for the authenticated user's landing experience:
    it surfaces the full catalog (not just matches) so the UI can display
    scholarships with an "Apply Now" action.
    """
    scholarships_in_db = await list_all_scholarships_ordered_by_award_amount()

    return [
        ScholarshipPublic(**sch.model_dump())
        for sch in scholarships_in_db
    ]