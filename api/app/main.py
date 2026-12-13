import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from . import people, tasks
from .core import pool
from .seed import seed


@asynccontextmanager
async def lifespan(app: FastAPI):
    pool.open(wait=True, timeout=60)
    with pool.connection() as conn:
        conn.execute("SELECT pg_advisory_xact_lock(727274)")
        conn.execute((Path(__file__).parent / "schema.sql").read_text())
    seed(demo=os.environ.get("SEED_DEMO", "false").lower() == "true")
    yield
    pool.close()


app = FastAPI(title="TeamFlow API", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def csrf_guard(request: Request, call_next):
    # A custom header cannot be sent cross-site without a CORS preflight, which we never allow.
    if request.method not in ("GET", "HEAD", "OPTIONS") and request.headers.get("x-requested-with") != "teamflow":
        return JSONResponse({"detail": "Missing request header"}, status_code=403)
    response = await call_next(request)
    response.headers.setdefault("Cache-Control", "no-store")
    return response


@app.get("/api/health")
def health():
    with pool.connection() as conn:
        conn.execute("SELECT 1")
    return {"ok": True}


app.include_router(tasks.router)
app.include_router(people.router)
