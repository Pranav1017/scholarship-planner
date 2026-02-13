from datetime import datetime, timedelta
import hashlib
import os
from typing import Any, Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from passlib.context import CryptContext

# Bcrypt only accepts up to 72 bytes. Pre-hash longer passwords with SHA-256.
BCRYPT_MAX_BYTES = 72


def _normalize_password_for_bcrypt(password: str) -> bytes:
    """Return password bytes for bcrypt; if longer than 72 bytes, use SHA-256 digest."""
    raw = password.encode("utf-8")
    if len(raw) <= BCRYPT_MAX_BYTES:
        return raw
    return hashlib.sha256(raw).digest()

from app.repositories.user_repository import get_user_by_id
from app.schemas.user import TokenPayload, UserInDB

# OAuth2 password flow: frontend/backend clients will POST to this token URL
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login")

# Password hashing configuration
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def get_jwt_settings() -> tuple[str, str, int]:
    """
    Read JWT configuration from the environment.

    - JWT_SECRET: secret key for signing tokens
    - JWT_ALGORITHM: signing algorithm (e.g. HS256)
    - JWT_ACCESS_TOKEN_EXPIRE_MINUTES: optional, default 60 minutes
    """
    secret = os.getenv("JWT_SECRET")
    algorithm = os.getenv("JWT_ALGORITHM", "HS256")
    if not secret:
        raise RuntimeError("JWT_SECRET is not configured")

    try:
        expire_minutes = int(os.getenv("JWT_ACCESS_TOKEN_EXPIRE_MINUTES", "60"))
    except ValueError:
        expire_minutes = 60

    return secret, algorithm, expire_minutes


def verify_password(plain_password: str, hashed_password: str) -> bool:
    normalized = _normalize_password_for_bcrypt(plain_password)
    return pwd_context.verify(normalized, hashed_password)


def get_password_hash(password: str) -> str:
    normalized = _normalize_password_for_bcrypt(password)
    return pwd_context.hash(normalized)


def create_access_token(
    subject: str,
    expires_delta: Optional[timedelta] = None,
    extra_claims: Optional[dict[str, Any]] = None,
) -> str:
    """
    Create a signed JWT access token.

    - subject: user id (stored in `sub` claim)
    - expires_delta: custom expiration window; if not provided, uses env default
    - extra_claims: additional claims to include in the token payload
    """
    secret, algorithm, default_expire_minutes = get_jwt_settings()
    if expires_delta is None:
        expires_delta = timedelta(minutes=default_expire_minutes)

    now = datetime.utcnow()
    expire = now + expires_delta

    payload: dict[str, Any] = {"sub": subject, "iat": int(now.timestamp()), "exp": int(expire.timestamp())}
    if extra_claims:
        payload.update(extra_claims)

    encoded_jwt = jwt.encode(payload, secret, algorithm=algorithm)
    return encoded_jwt


async def get_current_user(token: str = Depends(oauth2_scheme)) -> UserInDB:
    """
    FastAPI dependency that:
    - Decodes and validates a JWT access token
    - Loads the corresponding user from the database
    - Raises 401 or 404 if anything is invalid
    """
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate access token",
        headers={"WWW-Authenticate": "Bearer"},
    )

    try:
        secret, algorithm, _ = get_jwt_settings()
        payload = jwt.decode(token, secret, algorithms=[algorithm])
        token_data = TokenPayload(**payload)
    except (JWTError, ValueError):
        raise credentials_exception

    if not token_data.sub:
        raise credentials_exception

    user = await get_user_by_id(token_data.sub)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    return user