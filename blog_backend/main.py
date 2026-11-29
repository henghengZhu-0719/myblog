import shutil
from pathlib import Path
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from routers import user, article, ai, crawler_note, expenses

app = FastAPI()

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



@app.on_event("startup")
def init_expense_table():
    expenses.init_expenses()

app.include_router(expenses.router, prefix="/api", tags=["记账"])
