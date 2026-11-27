# router/article.py
import hashlib
from pathlib import Path
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session
from sqlalchemy.sql import func
from database import get_db
from models import Article, User
from schemas import ArticleCreate
from utils.auth_token import get_current_user
import asyncio

router = APIRouter()

_EDITOR_UPLOADS_DIR = Path(__file__).resolve().parent.parent / "data" / "uploads" / "editor"
_EDITOR_UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
_ALLOWED_IMAGE_TYPES = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/avif": ".avif",
}


@router.post("/media/image")
async def upload_editor_image(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    content_type = (file.content_type or "").split(";")[0].strip().lower()
    ext = _ALLOWED_IMAGE_TYPES.get(content_type)
    if not ext:
        suffix = Path(file.filename or "").suffix.lower()
        if suffix in {".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"}:
            ext = ".jpg" if suffix == ".jpeg" else suffix
        else:
            raise HTTPException(status_code=400, detail="仅支持上传 JPG/PNG/WebP/GIF/AVIF 图片")

    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="上传的图片为空")
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="图片大小不能超过 10MB")

    digest = hashlib.sha256(data).hexdigest()[:20]
    filename = f"{digest}{ext}"
    target = _EDITOR_UPLOADS_DIR / filename
    if not target.exists():
        target.write_bytes(data)

    return {"url": f"/api/uploads/editor/{filename}", "filename": filename}

# 发布文章
@router.post("/articles")
async def publish_article(article_create: ArticleCreate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    # 模型清洗内容（去除Emoji等）
    # result = await check_article(article_create.content, article_create.title)

    db_article = Article(
        title=article_create.title,    # 存清洗后的
        content=article_create.content,
        cover=(article_create.cover or "").strip() or "/api/uploads/default-cover.jpg",
        user_id=current_user.id,
    )
    db.add(db_article)
    db.commit()
    db.refresh(db_article)
    return db_article

# 获取用户发布的全部文章，分页
@router.get("/users/{username}/articles")
def get_article_list(username: str, page: int = 1, size: int = 10, db: Session = Depends(get_db)):
    # 查询用户是否存在,并获取id
    db_user = db.query(User).filter(User.username == username).first()
    if not db_user:
        raise HTTPException(status_code=200, detail="用户不存在")
    # 分页查询
    offset = (page - 1) * size

    # 查询用户的全部文章
    db_articles = db.query(Article).filter(Article.user_id == db_user.id).order_by(Article.updated_at.desc()).offset(offset).limit(size).all()
    # 计算总页数
    total = db.query(Article).filter(Article.user_id == db_user.id).count()
    total_page = (total + size - 1) // size
    return {"articles": db_articles, "total": total, "total_page": total_page}

# 点击文章详情
@router.get("/articles/{article_id}")
def get_article_detail(article_id: int, db: Session = Depends(get_db)):
    # 查询文章
    db_article = db.query(Article).filter(Article.id == article_id).first()
    if not db_article:
        raise HTTPException(status_code=404, detail="文章不存在")
    db_article.updated_at = func.now()
    db.commit()
    db.refresh(db_article)
    db_author = db.query(User).filter(User.id == db_article.user_id).first()
    return {"article": db_article, "author": db_author.username}

# 删除文章
@router.delete("/articles/{article_id}")
def delete_article(article_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    # 查询文章
    db_article = db.query(Article).filter(Article.id == article_id).first()
    if not db_article:
        raise HTTPException(status_code=404, detail="文章不存在")
    # 检查用户是否是文章作者
    if db_article.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="没有权限删除该文章")
    # 删除文章
    db.delete(db_article)
    db.commit()
    return {"message": "文章删除成功"}

# 编辑文章
@router.put("/articles/{article_id}")
def edit_article(article_id: int, article_create: ArticleCreate, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    # 查询文章
    db_article = db.query(Article).filter(Article.id == article_id).first()
    if not db_article:
        raise HTTPException(status_code=404, detail="文章不存在")
    # 判断权限
    if db_article.user_id != current_user.id:
        raise HTTPException(status_code=403, detail="没有权限编辑该文章")
    # 更新文章
    db_article.title = article_create.title
    db_article.content = article_create.content
    db_article.cover = article_create.cover
    db.commit()
    return {"message": "文章编辑成功"}