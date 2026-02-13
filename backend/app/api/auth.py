from fastapi import APIRouter, HTTPException, status

from app.repositories.user_repository import create_user, get_user_by_email
from app.schemas.user import Token, UserCreate, UserLogin, UserPublic
from app.security.auth import create_access_token, get_password_hash, verify_password

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


@router.post(
    "/register",
    response_model=UserPublic,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new user account",
)
async def register_user(payload: UserCreate) -> UserPublic:
    """
    Create a new user account.

    - Validates that the email is not already in use.
    - Hashes the provided password.
    - Persists the user in MongoDB.
    """
    existing = await get_user_by_email(payload.email)
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A user with this email already exists.",
        )

    hashed_password = get_password_hash(payload.password)
    user_in_db = await create_user(
        first_name=payload.first_name,
        last_name=payload.last_name,
        email=payload.email,
        hashed_password=hashed_password,
        notifications_enabled=payload.notifications_enabled,
    )

    return UserPublic(
        id=user_in_db.id,
        first_name=user_in_db.first_name,
        last_name=user_in_db.last_name,
        email=user_in_db.email,
        notifications_enabled=user_in_db.notifications_enabled,
        created_at=user_in_db.created_at,
        updated_at=user_in_db.updated_at,
    )


@router.post(
    "/login",
    response_model=Token,
    status_code=status.HTTP_200_OK,
    summary="Log in and obtain a JWT access token",
)
async def login(payload: UserLogin) -> Token:
    """
    Authenticate a user and return a JWT access token.

    - Looks up the user by email.
    - Verifies the provided password against the stored hash.
    - Returns an access token on success.
    """
    user = await get_user_by_email(payload.email)
    if user is None or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Incorrect email or password.",
        )

    access_token = create_access_token(subject=user.id)
    return Token(access_token=access_token)