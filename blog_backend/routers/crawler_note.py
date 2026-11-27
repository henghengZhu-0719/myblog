import json
import logging

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from models import User
from services.crawler_note_service import get_crawler_note_service
from utils.auth_token import get_current_user

logger = logging.getLogger(__name__)

router = APIRouter()


class CrawlerNoteChatRequest(BaseModel):
    message: str
    thread_id: str | None = None


class ExtractUrlRequest(BaseModel):
    url: str
    save: bool = False
    title: str | None = None


@router.get("/status")
def crawler_note_status():
    """获取爬虫笔记 Agent 服务状态"""
    return get_crawler_note_service().get_status()


@router.post("/extract")
def extract_webpage(
    request: ExtractUrlRequest,
    current_user: User = Depends(get_current_user),
):
    """直接抓取网页正文，可选直接保存为当前用户的笔记"""
    service = get_crawler_note_service()
    result = service.extract_and_optionally_save(
        url=request.url.strip(),
        user_id=current_user.id,
        save=request.save,
        custom_title=request.title,
    )
    if not result.get("success"):
        raise HTTPException(status_code=400, detail=result.get("error", "网页抓取失败"))
    return result


@router.post("/chat")
async def crawler_note_chat(
    request: CrawlerNoteChatRequest,
    current_user: User = Depends(get_current_user),
):
    """爬虫笔记 Agent 流式对话（SSE）：支持传入网页链接自动抓取、整理并保存为博客笔记"""
    service = get_crawler_note_service()

    async def generator():
        try:
            async for payload in service.stream_chat(
                message=request.message,
                user_id=current_user.id,
                thread_id=request.thread_id,
            ):
                yield f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"
        except Exception as exc:
            logger.exception("CrawlerNoteService stream failed")
            yield f"data: {json.dumps({'type': 'error', 'content': str(exc)}, ensure_ascii=False)}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )
