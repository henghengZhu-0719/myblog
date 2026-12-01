import shutil
from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from config import blog_bind_ip
from database import Base, SessionLocal, engine
from routers import user, article, ai, crawler_note, expenses
from utils.owner import initialize_owner


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        app.state.owner_id = initialize_owner(db)
    yield


app = FastAPI(lifespan=lifespan)


@app.middleware("http")
async def reject_cross_origin_writes(request: Request, call_next):
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        origin = request.headers.get("origin")
        host = request.headers.get("host", "").lower()
        if request.headers.get("sec-fetch-site") in {"cross-site", "same-site"} or (
            origin is not None and origin.lower() not in {f"http://{host}", f"https://{host}"}
        ):
            return JSONResponse({"detail": "不允许跨站修改数据"}, status_code=403)
    return await call_next(request)


app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", blog_bind_ip])

_backend_dir = Path(__file__).resolve().parent
_uploads_dir = _backend_dir / "data" / "uploads"
_uploads_dir.mkdir(parents=True, exist_ok=True)
_default_cover_src = _backend_dir / "assets" / "default-cover.jpg"
_default_cover_dst = _uploads_dir / "default-cover.jpg"
if _default_cover_src.exists() and not _default_cover_dst.exists():
    shutil.copy2(_default_cover_src, _default_cover_dst)
app.mount("/api/uploads", StaticFiles(directory=str(_uploads_dir)), name="uploads")

app.include_router(user.router, prefix="/api", tags=["用户"])
app.include_router(article.router, prefix="/api", tags=["文章"])
app.include_router(ai.router, prefix="/api/ai", tags=["AI"])
app.include_router(crawler_note.router, prefix="/api/crawler-note", tags=["爬虫笔记服务"])
app.include_router(expenses.router, prefix="/api", tags=["记账"])
