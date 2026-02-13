from functools import lru_cache
import os
from typing import Optional

from motor.motor_asyncio import (
    AsyncIOMotorClient,
    AsyncIOMotorDatabase,
    AsyncIOMotorCollection,
)


DEFAULT_DB_NAME = "scholarship_planner"


def get_mongodb_uri() -> str:
    uri = os.getenv("MONGODB_URI")
    if not uri:
        raise RuntimeError("MONGODB_URI is not configured")
    return uri


@lru_cache(maxsize=1)
def get_client() -> AsyncIOMotorClient:
    """
    Lazily create and cache a single AsyncIOMotorClient instance.

    This is separate from the health-check client used in app.main to keep
    repository access centralized here.
    """
    uri = get_mongodb_uri()
    return AsyncIOMotorClient(uri)


def get_database(db_name: Optional[str] = None) -> AsyncIOMotorDatabase:
    if db_name is None:
        db_name = os.getenv("MONGODB_DB_NAME", DEFAULT_DB_NAME)
    client = get_client()
    return client[db_name]


def get_user_collection() -> AsyncIOMotorCollection:
    db = get_database()
    return db["users"]