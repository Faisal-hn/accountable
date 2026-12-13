from __future__ import annotations

import os
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.db import get_engine
from backend.routes.activities import router as activities_router
from backend.routes.contacts import router as contacts_router
from backend.routes.dashboard import router as dashboard_router
from backend.routes.deals import router as deals_router
from backend.routes.organizations import router as organizations_router
from backend.schema import create_tables
from backend.seed import seed_if_empty


@asynccontextmanager
async def lifespan(_app: FastAPI):
    engine = get_engine()
    create_tables(engine)
    if os.environ.get("ACCOUNTABLE_SEED") != "0":
        seed_if_empty(engine)
    yield


app = FastAPI(title="Accountable", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5173",
        "http://localhost:5173",
        "http://127.0.0.1:5174",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

api = APIRouter(prefix="/api")


@api.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


api.include_router(dashboard_router)
api.include_router(organizations_router)
api.include_router(contacts_router)
api.include_router(deals_router)
api.include_router(activities_router)
app.include_router(api)
