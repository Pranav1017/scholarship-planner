from datetime import datetime
from typing import Optional

from pydantic import BaseModel, EmailStr, Field


class UserBase(BaseModel):
    first_name: Optional[str] = Field(
        default="",
        min_length=0,
        description="User's first name",
    )
    last_name: Optional[str] = Field(
        default="",
        min_length=0,
        description="User's last name",
    )
    email: EmailStr = Field(..., description="Unique email address for the user")
    notifications_enabled: bool = Field(
        default=True,
        description="Whether the user has opted in to email notifications",
    )


class UserCreate(UserBase):
    password: str = Field(
        ...,
        min_length=8,
        description="Plain text password for registration",
    )


class UserInDB(UserBase):
    id: str = Field(..., description="MongoDB document ID as a string")
    hashed_password: str = Field(..., description="BCrypt-hashed password")
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class UserPublic(UserBase):
    id: str = Field(..., description="MongoDB document ID as a string")
    created_at: datetime
    updated_at: datetime


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class TokenPayload(BaseModel):
    sub: str  # user id
    exp: Optional[int] = None