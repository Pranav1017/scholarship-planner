from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from dotenv import load_dotenv
import logging
import os

from app.api.auth import router as auth_router
from app.api.users import router as users_router
from app.api.profile import router as profile_router
from app.api.matching import router as matching_router
from app.api.scholarships import router as scholarships_router
from app.api.roadmap import router as roadmap_router
from app.api.step_tracker import router as step_tracker_router
from app.api.notifications import router as notifications_router

load_dotenv()
logger = logging.getLogger(__name__)

app = FastAPI(
    title="Scholarship Planner API",
    version="0.1.0",
)

# CORS configuration for local dev; explicitly allow Next.js dev origin
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register API routers
app.include_router(auth_router)
app.include_router(users_router)
app.include_router(profile_router)
app.include_router(matching_router)
app.include_router(scholarships_router)
app.include_router(roadmap_router)
app.include_router(step_tracker_router)
app.include_router(notifications_router)

mongo_client: AsyncIOMotorClient | None = None


def get_mongo_uri() -> str | None:
    """
    Read MONGODB_URI from environment.
    The actual value should be configured in a .env file or environment variable.
    """
    return os.getenv("MONGODB_URI")


def _uri_with_timeout(uri: str, timeout_ms: int = 5000) -> str:
    """Append serverSelectionTimeoutMS so connection attempts fail fast instead of hanging."""
    sep = "&" if "?" in uri else "?"
    return f"{uri}{sep}serverSelectionTimeoutMS={timeout_ms}"


@app.on_event("startup")
async def startup_event() -> None:
    """
    Initialize a shared MongoDB client on application startup.
    If MongoDB is unreachable, the app still starts; health check will report degraded.
    """
    global mongo_client
    mongo_uri = get_mongo_uri()
    if not mongo_uri:
        return

    try:
        mongo_client = AsyncIOMotorClient(_uri_with_timeout(mongo_uri))
        await mongo_client.admin.command("ping")
    except Exception as e:
        logger.warning("MongoDB not available at startup: %s. App will run with degraded DB.", e)
        mongo_client = None


@app.on_event("shutdown")
async def shutdown_event() -> None:
    """
    Close the MongoDB client when the application shuts down.
    """
    global mongo_client
    if mongo_client is not None:
        mongo_client.close()
        mongo_client = None


@app.get("/api/v1/health")
async def health_check() -> dict:
    """
    Health check: always returns 200 so callers can tell the API is running.
    Includes database status so the frontend can show "DB not configured" vs "all ok".
    """
    mongo_uri = get_mongo_uri()
    if not mongo_uri:
        return {
            "status": "degraded",
            "database": "not_configured",
            "detail": "MONGODB_URI is not set in .env. Set it for auth and data.",
        }

    if mongo_client is None:
        return {
            "status": "degraded",
            "database": "not_initialized",
            "detail": "MongoDB client was not initialized at startup.",
        }

    try:
        await mongo_client.admin.command("ping")
        return {"status": "ok", "database": "connected"}
    except Exception as exc:  # noqa: BLE001
        return {
            "status": "degraded",
            "database": "error",
            "detail": f"Database connection failed: {exc}",
        }