from secrets import token_urlsafe

from fastapi import Request
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from config import blog_owner_username
from models import User


def initialize_owner(db: Session) -> int:
    users = db.query(User)
    if blog_owner_username:
        owner = users.filter_by(username=blog_owner_username).first()
        if owner is not None:
            return owner.id
        if users.first() is not None:
            raise RuntimeError("BLOG_OWNER_USERNAME 必须是已有的用户名")
    else:
        existing = users.order_by(User.id).limit(2).all()
        if len(existing) > 1:
            raise RuntimeError("数据库有多个用户，请设置 BLOG_OWNER_USERNAME")
        if existing:
            return existing[0].id

    username = blog_owner_username or "owner"
    owner = User(username=username, password=token_urlsafe())
    db.add(owner)
    try:
        db.flush()
        owner_id = owner.id
        db.commit()
    except IntegrityError:
        db.rollback()
        owner = users.filter_by(username=username).first()
        if owner is None:
            raise
        owner_id = owner.id
    return owner_id


def get_owner_id(request: Request) -> int:
    return request.app.state.owner_id
