"""
专属爬虫 Agent 保存为笔记服务 (Crawler-to-Note Agent Service)

迁移并重构自 MyWeb 的网页提取 + LangGraph ReAct Agent 方案：
- 网页正文抓取：微信公众号使用外部 RPA，其他网页使用 curl_cffi + BeautifulSoup
- 智能整理与入库：LangGraph ReAct Agent + MemorySaver，将抓取内容整理为结构化 Markdown 笔记并直接写入本项目的 Article 表
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, as_completed
from contextlib import contextmanager
import asyncio
import contextvars
import hashlib
import json
import logging
import os
import re
import threading
import time
from pathlib import Path
from typing import Any, AsyncIterator
from urllib.parse import ParseResult, urldefrag, urljoin, urlparse

from curl_cffi import requests, CurlInfo, CurlOpt
from curl_cffi.curl import CURL_WRITEFUNC_ERROR
from curl_cffi.requests.exceptions import RequestException, Timeout
from charset_normalizer import from_bytes
from bs4 import BeautifulSoup
from dotenv import load_dotenv
from langchain_core.tools import tool
from langchain_openai import ChatOpenAI
from langgraph.checkpoint.memory import MemorySaver
from langgraph.prebuilt import create_react_agent
from markdownify import markdownify as html_to_markdown

from database import SessionLocal
from models.article import Article

logger = logging.getLogger(__name__)

# 加载项目根目录和后端目录的 .env
_BACKEND_DIR = Path(__file__).resolve().parent.parent
load_dotenv(_BACKEND_DIR.parent / ".env")
load_dotenv(_BACKEND_DIR / ".env")

_NOTE_IMAGES_DIR = _BACKEND_DIR / "data" / "uploads" / "notes"
_NOTE_IMAGES_DIR.mkdir(parents=True, exist_ok=True)

_CONTENT_TYPE_EXT = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/bmp": ".bmp",
    "image/avif": ".avif",
}

# 请求级上下文：绑定当前用户 ID 与本次对话中保存的新笔记列表
_current_user_id: contextvars.ContextVar[int | None] = contextvars.ContextVar(
    "crawler_note_user_id", default=None
)
_saved_notes_var: contextvars.ContextVar[list[dict[str, Any]] | None] = contextvars.ContextVar(
    "crawler_note_saved_notes", default=None
)

# A single extraction owns its retries; the Agent must not multiply them.
PAGE_NETWORK_BUDGET_SEC = 38.0
PAGE_TOTAL_BUDGET_SEC = 55.0
AGENT_BUDGET_SEC = 120.0
MAX_PAGES_PER_TURN = 3
MAX_HTML_BYTES = 5 * 1024 * 1024
DEFAULT_WECHAT_RPA_BASE_URL = "http://43.142.39.80:8080"
_fetch_turn: contextvars.ContextVar[dict | None] = contextvars.ContextVar("crawler_fetch_turn", default=None)

MAX_CONTENT_CHARS = 15000
MAX_IMAGES_PER_PAGE = 20
MAX_IMAGE_BYTES = 3 * 1024 * 1024  # 单张图片上限 3MB（避免超大 GIF 拖慢抓取）
IMAGE_DOWNLOAD_DEADLINE_SEC = 8.0  # 单张图片总下载时长上限（秒）
TOTAL_IMAGES_TIMEOUT_SEC = 20.0    # 整页图片并发下载总时长上限（秒）

SYSTEM_PROMPT = """你是一个专属的「网页抓取与笔记整理」AI 助手。

你具备以下工具能力：
1. `extract_webpage_content(url)`：抓取并提取指定网页的标题、Markdown 正文，并自动把网页图片下载到本地（以 `![...](/api/uploads/notes/...)` 形式嵌入正文中）。
2. `save_note(title, content, cover)`：将整理好的 Markdown 笔记保存到用户的博客文章库中。
3. `list_my_notes(limit)`：查看用户最近已保存的笔记列表，方便去重或参考。
4. `web_search(query)`（如已配置 Tavily）：联网补充背景资料。

工作原则：
- 当用户提供一个或多个网页链接，并要求抓取、总结或保存为笔记时：
  1. 先调用 `extract_webpage_content` 提取网页内容与本地图片链接；
  2. 将抓取到的内容提炼、清洗、结构化为排版清晰的 Markdown 笔记（包含核心摘要、关键要点、必要的代码或引用，以及原文链接）；
  3. **务必保留正文中已下载到本地的图片 Markdown 链接（`/api/uploads/notes/...`）**，不要丢弃或改写图片路径；如有图片，可将第一张图片路径传给 `cover`；
  4. 调用 `save_note(title, content, cover)` 将笔记保存到用户的博客文章库；
  5. 回复用户保存结果（含笔记标题、ID 和已保存图片数量）及内容概要。
- 如果用户只是询问网页内容而未要求保存，则只抓取并总结，不主动调用 `save_note`。
- 抓取工具内部已进行有限重试；同一 URL 每轮只调用一次。失败后报告原因，不要再次请求同一链接，不要编造正文或将验证页面、错误信息保存为文章。建议用户在浏览器打开并复制正文。
- 保持回复简洁、结构清晰、使用中文。
"""


class PageFetchError(Exception):
    """User-readable extraction failure."""


_TIMINGS = {
    "dns": CurlInfo.NAMELOOKUP_TIME,
    "tcp": CurlInfo.CONNECT_TIME,
    "tls": CurlInfo.APPCONNECT_TIME,
    "ttfb": CurlInfo.STARTTRANSFER_TIME,
    "total": CurlInfo.TOTAL_TIME,
}
_RETRYABLE_CURL_CODES = {5, 6, 7, 16, 18, 28, 35, 52, 55, 56, 92}


def _parse_web_url(url: str) -> ParseResult:
    try:
        parsed = urlparse(url)
        if parsed.scheme in ("http", "https") and parsed.hostname and parsed.username is None:
            return parsed
    except ValueError:
        pass
    raise PageFetchError("请输入有效的 HTTP 或 HTTPS 网页链接。")


def _fetch_wechat_article(url: str, deadline: float) -> tuple[str, str, str, str]:
    base_url = os.getenv("WECHAT_RPA_BASE_URL", "").strip() or DEFAULT_WECHAT_RPA_BASE_URL
    remaining = deadline - time.monotonic()
    if remaining < 1:
        raise PageFetchError("微信文章抓取超时，请稍后再试。")

    chunks = bytearray()
    oversized = False

    def collect(chunk: bytes):
        nonlocal oversized
        if len(chunks) + len(chunk) > MAX_HTML_BYTES:
            oversized = True
            return CURL_WRITEFUNC_ERROR
        chunks.extend(chunk)
        return len(chunk)

    try:
        with requests.Session(curl_options={
            CurlOpt.CONNECTTIMEOUT_MS: int(min(5.0, remaining) * 1000),
            CurlOpt.PROTOCOLS: 3,
        }) as session:
            response = session.post(
                f"{base_url.rstrip('/')}/api/v1/wechat/fetch",
                json={"url": url, "include_raw_html": False, "strict_domain": True},
                timeout=remaining,
                allow_redirects=False,
                content_callback=collect,
            )
    except RequestException as exc:
        if oversized:
            raise PageFetchError("微信抓取服务响应超过 5 MB。") from exc
        if exc.code == 28:
            raise PageFetchError("微信文章抓取超时，请稍后再试。") from exc
        logger.warning("微信抓取服务连接失败 curl=%s", exc.code)
        raise PageFetchError("无法连接微信抓取服务，请稍后再试。") from exc
    if not 200 <= response.status_code < 300:
        raise PageFetchError(f"微信抓取服务返回 HTTP {response.status_code}，请稍后再试。")

    try:
        data = json.loads(chunks)
    except ValueError as exc:
        raise PageFetchError("微信抓取服务返回了无效的响应。") from exc
    if not isinstance(data, dict):
        raise PageFetchError("微信抓取服务返回了无效的响应。")
    status = data.get("status")
    if status == "blocked":
        raise PageFetchError("微信公众号要求安全验证或限制访问，请在微信或浏览器打开原文。")
    if status == "unavailable":
        raise PageFetchError("微信公众号文章已删除或不可查看。")
    article = data.get("article")
    if status != "ok" or not isinstance(article, dict):
        raise PageFetchError("微信抓取服务返回了无效的文章数据。")

    final_url = data.get("final_url") or url
    if not isinstance(final_url, str) or _parse_web_url(final_url).hostname != "mp.weixin.qq.com":
        raise PageFetchError("微信抓取服务返回了无效的文章链接。")
    title = article.get("title") or data.get("page_title") or url
    html = article.get("content_html") or ""
    text = article.get("content_text") or ""
    if not all(isinstance(field, str) for field in (title, html, text)):
        raise PageFetchError("微信抓取服务返回了无效的文章数据。")
    return final_url, title.strip() or url, html, text.strip()


def _timing_info(response) -> dict:
    infos = getattr(response, "infos", {}) or {}
    return {key: round(float(infos[info]), 3) for key, info in _TIMINGS.items() if info in infos and isinstance(infos[info], (float, int))}


def _network_failure(exc, timings: dict) -> str:
    code = getattr(exc, "code", None)
    if code == 28:
        if timings.get("ttfb", 0) > 0:
            phase = "响应正文传输"
        elif timings.get("tls", 0) > 0 or timings.get("tcp", 0) > 0:
            phase = "连接后等待响应"
        else:
            phase = "连接或响应（具体阶段未取得）"
        return f"{phase}超时（curl 28）"
    return {5: "代理域名解析失败", 6: "目标域名解析失败", 7: "无法建立连接", 35: "TLS 握手失败", 60: "TLS 证书验证失败"}.get(code, f"网络请求失败（curl {code or 'unknown'}）")


def _fetch_html(url: str, deadline: float):
    parsed = _parse_web_url(url)
    headers = {
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "zh-CN,zh;q=0.9",
    }
    # Keep TLS validation enabled. Only retry transient transport errors / 5xx.
    profiles = [("safari_ios", "v2", 15.0), ("chrome", "v1", 23.0)]
    diagnostics = []
    for index, (profile, http_version, limit) in enumerate(profiles, 1):
        remaining = deadline - time.monotonic()
        if remaining < 1:
            break
        timeout = min(remaining, limit)
        started = time.monotonic()
        chunks = bytearray()
        oversized = False

        def collect(chunk: bytes):
            nonlocal oversized
            if len(chunks) + len(chunk) > MAX_HTML_BYTES:
                oversized = True
                return CURL_WRITEFUNC_ERROR
            chunks.extend(chunk)
            return len(chunk)

        try:
            with requests.Session(
                impersonate=profile,
                curl_infos=list(_TIMINGS.values()),
                curl_options={CurlOpt.PROTOCOLS: 3},
            ) as session:
                current_url = url
                for _ in range(6):
                    # Inspect redirects before contacting their destination so WeChat
                    # articles reached through short links also go through the RPA.
                    hop_timeout = started + timeout - time.monotonic()
                    if hop_timeout < 0.001:
                        raise Timeout("Redirect chain timed out", code=28)
                    session.curl_options[CurlOpt.CONNECTTIMEOUT_MS] = int(min(5.0, hop_timeout) * 1000)
                    chunks.clear()
                    response = session.get(
                        current_url, headers=headers, allow_redirects=False,
                        timeout=hop_timeout, http_version=http_version, content_callback=collect,
                    )
                    if not response.redirect_url:
                        break
                    redirect = _parse_web_url(response.redirect_url)
                    if redirect.hostname == "mp.weixin.qq.com":
                        return response
                    current_url = response.redirect_url
                else:
                    raise PageFetchError("网页重定向次数超过上限。")
                timings = _timing_info(response)
                logger.info("page_fetch host=%s attempt=%d profile=%s http=%s status=%s timings=%s elapsed=%.3f",
                            parsed.hostname, index, profile, http_version, response.status_code, timings, time.monotonic() - started)
                status = response.status_code
                if status in (401, 403, 429):
                    raise PageFetchError(f"目标网站拒绝访问或限制请求（HTTP {status}），已停止重试。请在浏览器打开原文。")
                if status in (408, 500, 502, 503, 504):
                    diagnostics.append(f"第{index}次 HTTP {status}")
                    continue
                if status >= 400:
                    raise PageFetchError(f"目标网站返回 HTTP {status}。")
                if not chunks:
                    raise PageFetchError("目标网站返回空响应。")
                content_type = response.headers.get("Content-Type", "").lower()
                if content_type and not any(t in content_type for t in ("text/html", "application/xhtml+xml", "text/plain")):
                    raise PageFetchError("目标链接未返回可提取的网页正文。")
                response.content = bytes(chunks)
                return response
        except PageFetchError:
            raise
        except Exception as exc:
            if oversized:
                raise PageFetchError("网页响应超过 5 MB，已停止下载。") from None
            timings = _timing_info(getattr(exc, "response", None))
            reason = _network_failure(exc, timings)
            elapsed = time.monotonic() - started
            diagnostics.append(f"第{index}次 {reason}（{elapsed:.1f}秒）")
            logger.warning("page_fetch host=%s attempt=%d profile=%s http=%s curl=%s timings=%s elapsed=%.3f",
                           parsed.hostname, index, profile, http_version, getattr(exc, "code", None), timings, elapsed)
            if getattr(exc, "code", None) not in _RETRYABLE_CURL_CODES:
                break
    raise PageFetchError("网页抓取失败：" + ("；".join(diagnostics) or "网络时间预算已耗尽") +
                         "。已停止重试，请稍后再试或手动复制原文。")


def _download_image(
    img_url: str,
    referer: str,
    page_deadline: float,
) -> tuple[str, int] | None:
    """流式下载单张远程图片到本地 data/uploads/notes/，严格限制体积与总耗时。"""
    if not img_url or img_url.startswith("data:"):
        return None
    parsed = urlparse(img_url)
    if parsed.scheme not in ("http", "https"):
        return None

    deadline = min(page_deadline, time.monotonic() + IMAGE_DOWNLOAD_DEADLINE_SEC)
    remaining = deadline - time.monotonic()
    if remaining < 0.5:
        return None
    try:
        with requests.Session(impersonate="safari_ios", curl_options={CurlOpt.CONNECTTIMEOUT_MS: int(min(4, remaining) * 1000), CurlOpt.TIMEOUT_MS: int(remaining * 1000), CurlOpt.PROTOCOLS: 3, CurlOpt.REDIR_PROTOCOLS: 3}) as session, session.stream(
            "GET", img_url,
            headers={
                "Referer": referer,
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
            },
            timeout=remaining,
            max_redirects=5,
        ) as resp:
            resp.raise_for_status()

            content_type = (resp.headers.get("Content-Type") or "").split(";")[0].strip().lower()
            if content_type and not content_type.startswith("image/"):
                return None
            if content_type == "image/svg+xml":
                return None

            content_len = resp.headers.get("Content-Length")
            if content_len and content_len.isdigit() and int(content_len) > MAX_IMAGE_BYTES:
                return None

            chunks: list[bytes] = []
            total_size = 0
            for chunk in resp.iter_content():
                if not chunk:
                    continue
                total_size += len(chunk)
                if total_size > MAX_IMAGE_BYTES or time.monotonic() > deadline:
                    return None
                chunks.append(chunk)

        if total_size < 256:
            return None

        data = b"".join(chunks)
        ext = _CONTENT_TYPE_EXT.get(content_type)
        if not ext:
            path_ext = Path(parsed.path).suffix.lower()
            ext = path_ext if path_ext in {".jpg", ".jpeg", ".png", ".webp", ".gif", ".bmp", ".avif"} else ".jpg"
            if ext == ".jpeg":
                ext = ".jpg"

        digest = hashlib.sha256(data).hexdigest()[:20]
        filename = f"{digest}{ext}"
        file_path = _NOTE_IMAGES_DIR / filename
        if not file_path.exists():
            file_path.write_bytes(data)

        return f"/api/uploads/notes/{filename}", total_size
    except Exception as exc:
        logger.debug("图片下载跳过 (%s): %s", img_url, exc)
        return None


def _select_main_container(soup: BeautifulSoup):
    """优先选择通用网页的正文容器。"""
    for selector in ("article", "main", ".article-content", ".post-content", "#content"):
        node = soup.select_one(selector)
        if node and len(node.get_text(strip=True)) >= 120:
            return node

    return soup.body or soup


def fetch_webpage(
    url: str,
    max_chars: int = MAX_CONTENT_CHARS,
    download_images: bool = True,
    max_images: int = MAX_IMAGES_PER_PAGE,
) -> dict[str, Any]:
    """提取网页标题、Markdown 正文，并并发将图片下载保存到本地目录。"""
    started = time.monotonic()
    deadline = started + PAGE_TOTAL_BUDGET_SEC
    turn = _fetch_turn.get()
    if turn is not None:
        deadline = min(deadline, turn["deadline"])
    host = None
    try:
        host = _parse_web_url(url).hostname
        network_deadline = min(deadline, started + PAGE_NETWORK_BUDGET_SEC)
        response = None
        wechat_url = url
        if host != "mp.weixin.qq.com":
            response = _fetch_html(url, network_deadline)
            wechat_url = response.redirect_url

        article_text = ""
        if wechat_url:
            final_url, title, html, article_text = _fetch_wechat_article(wechat_url, network_deadline)
            soup = BeautifulSoup(html, "html.parser")
        else:
            final_url = response.url
            declared = response.headers.get("Content-Type", "")
            if "charset=" in declared.lower() and response.encoding.lower() not in ("iso-8859-1", "latin-1"):
                soup = BeautifulSoup(response.text, "html.parser")
            else:
                soup = BeautifulSoup(response.content, "html.parser")
                if not soup.original_encoding or soup.original_encoding.lower() in ("iso-8859-1", "windows-1252"):
                    detected = from_bytes(response.content).best()
                    if detected is not None:
                        soup = BeautifulSoup(str(detected), "html.parser")

            title = soup.title.string.strip() if soup.title and soup.title.string else ""
            if not title:
                h1 = soup.find("h1")
                title = h1.get_text(strip=True) if h1 else url

        for tag in soup(["script", "style", "nav", "footer", "header", "noscript"]):
            tag.decompose()

        body = (soup.select_one("#js_content") or soup) if wechat_url else _select_main_container(soup)

        # 第一遍：收集所有合法图片并按出现顺序去重
        img_entries: list[tuple[Any, str, str]] = []
        unique_urls: list[str] = []
        seen_set: set[str] = set()

        for img in body.find_all("img"):
            raw_src = (
                img.get("data-src")
                or img.get("data-original")
                or img.get("data-actualsrc")
                or img.get("src")
                or ""
            ).strip()
            if not raw_src or raw_src.startswith("data:"):
                img.decompose()
                continue

            abs_url = urljoin(final_url, raw_src)
            alt = (img.get("alt") or "").strip()
            img_entries.append((img, abs_url, alt))
            if download_images and abs_url not in seen_set and len(unique_urls) < max_images:
                seen_set.add(abs_url)
                unique_urls.append(abs_url)

        # 第二遍：并发下载图片（最多 8 路并发，严格控制总超时）
        downloaded_map: dict[str, tuple[str, int]] = {}
        image_budget = min(TOTAL_IMAGES_TIMEOUT_SEC, max(0.0, deadline - time.monotonic()))
        if download_images and unique_urls and image_budget >= 0.5:
            worker_count = min(8, len(unique_urls))
            pool = ThreadPoolExecutor(max_workers=worker_count)
            future_to_url = {
                pool.submit(_download_image, u, final_url, deadline): u
                for u in unique_urls
            }
            try:
                for fut in as_completed(future_to_url, timeout=image_budget):
                    u = future_to_url[fut]
                    try:
                        res = fut.result()
                        if res:
                            downloaded_map[u] = res
                    except Exception:
                        pass
            except TimeoutError:
                logger.warning("部分图片下载超过总时长上限 (%.1fs)，已保留已完成图片", image_budget)
            finally:
                pool.shutdown(wait=False, cancel_futures=True)

        # 第三遍：回填本地图片地址并按顺序记录图片清单
        saved_images: list[dict[str, Any]] = []
        recorded_urls: set[str] = set()
        for img, abs_url, alt in img_entries:
            if abs_url in downloaded_map:
                local_url, size_bytes = downloaded_map[abs_url]
                img["src"] = local_url
                if abs_url not in recorded_urls:
                    recorded_urls.add(abs_url)
                    saved_images.append(
                        {
                            "local_url": local_url,
                            "original_url": abs_url,
                            "alt": alt,
                            "size": size_bytes,
                        }
                    )
            else:
                img["src"] = abs_url

        markdown_body = html_to_markdown(
            str(body),
            heading_style="ATX",
            bullets="-",
        )
        markdown_body = re.sub(r"\n{3,}", "\n\n", markdown_body.strip() or article_text)
        if not markdown_body:
            raise PageFetchError("未提取到有效正文。")

        truncated = len(markdown_body) > max_chars
        if truncated:
            markdown_body = markdown_body[:max_chars] + "\n\n...[内容过长已截断]"

        # 封面优先选第一张非小图标（>= 10KB）的图片
        cover = ""
        for item in saved_images:
            if item.get("size", 0) >= 10240:
                cover = item["local_url"]
                break
        if not cover and saved_images:
            cover = saved_images[0]["local_url"]

        return {
            "success": True,
            "url": final_url,
            "title": title[:200],
            "content": markdown_body,
            "length": len(markdown_body),
            "truncated": truncated,
            "images": saved_images,
            "image_count": len(saved_images),
            "cover": cover,
        }
    except Exception as exc:
        logger.warning("网页提取失败 host=%s type=%s", host, type(exc).__name__)
        return {
            "success": False,
            "url": url,
            "error": str(exc) if isinstance(exc, PageFetchError) else "网页提取异常，请稍后重试。",
        }


def save_article_to_db(user_id: int, title: str, content: str, cover: str = "") -> dict[str, Any]:
    """将整理后的 Markdown 笔记保存到 Article 表（如未传 cover，自动提取正文首张本地图作为封面）。"""
    effective_cover = (cover or "").strip()
    if not effective_cover and content:
        match = re.search(r"!\[[^\]]*\]\((/api/uploads/notes/[^)\s]+)\)", content)
        if match:
            effective_cover = match.group(1)

    db = SessionLocal()
    try:
        article = Article(
            user_id=user_id,
            title=(title or "未命名网页笔记").strip()[:200],
            content=content,
            cover=effective_cover or None,
        )
        db.add(article)
        db.commit()
        db.refresh(article)
        return {
            "id": article.id,
            "title": article.title,
            "user_id": article.user_id,
            "cover": article.cover,
            "length": len(article.content or ""),
            "action": "created",
        }
    finally:
        db.close()


def update_article_in_db(
    user_id: int,
    article_id: int,
    title: str = "",
    content: str = "",
    cover: str = "",
) -> dict[str, Any] | None:
    """更新当前用户的已有博客文章，返回更新后的元信息；不存在或无权限时返回 None。"""
    db = SessionLocal()
    try:
        article = (
            db.query(Article)
            .filter(Article.id == article_id, Article.user_id == user_id)
            .first()
        )
        if not article:
            return None

        if title and title.strip():
            article.title = title.strip()[:200]
        if content and content.strip():
            article.content = content
        effective_cover = (cover or "").strip()
        if effective_cover:
            article.cover = effective_cover
        elif not article.cover and article.content:
            match = re.search(r"!\[[^\]]*\]\((/api/uploads/notes/[^)\s]+)\)", article.content)
            if match:
                article.cover = match.group(1)

        db.commit()
        db.refresh(article)
        return {
            "id": article.id,
            "title": article.title,
            "user_id": article.user_id,
            "cover": article.cover,
            "length": len(article.content or ""),
            "action": "updated",
        }
    finally:
        db.close()


@contextmanager
def bind_note_request_context(
    user_id: int,
    saved_notes: list[dict[str, Any]],
    budget_sec: float = AGENT_BUDGET_SEC,
):
    """为单次请求绑定用户归属、保存结果收集器与网页抓取预算上下文。"""
    user_token = _current_user_id.set(user_id)
    notes_token = _saved_notes_var.set(saved_notes)
    fetch_token = _fetch_turn.set(
        {"deadline": time.monotonic() + budget_sec, "seen": set(), "lock": threading.Lock()}
    )
    try:
        yield
    finally:
        _fetch_turn.reset(fetch_token)
        _current_user_id.reset(user_token)
        _saved_notes_var.reset(notes_token)


@tool
def extract_webpage_content(url: str) -> str:
    """提取指定 URL 网页的标题、Markdown 正文，并自动下载保存图片到本地。"""
    turn = _fetch_turn.get()
    if turn is not None:
        key = urldefrag(url.strip())[0]
        with turn["lock"]:
            if time.monotonic() >= turn["deadline"]:
                return "本轮抓取时间预算已耗尽，请稍后重试。"
            if key in turn["seen"]:
                return "该链接本轮已经请求过，请使用此前工具结果，不再重复抓取。"
            if len(turn["seen"]) >= MAX_PAGES_PER_TURN:
                return "本轮最多抓取 3 个不同网页，请分批提交。"
            turn["seen"].add(key)
    result = fetch_webpage(url, download_images=True)
    if not result["success"]:
        return f"提取失败 ({url}): {result['error']}。不要重复请求或保存错误内容。"

    image_section = ""
    if result["images"]:
        img_lines = [f"- `![{img['alt'] or '图片'}]({img['local_url']})`" for img in result["images"]]
        image_section = (
            f"\n已保存到本地的图片（共 {result['image_count']} 张，整理笔记时请保留这些 Markdown 图片链接）：\n"
            + "\n".join(img_lines)
            + "\n"
        )

    return (
        f"网页标题：{result['title']}\n"
        f"原文链接：{result['url']}\n"
        f"推荐封面：{result['cover'] or '无'}"
        f"{image_section}\n"
        f"正文内容（Markdown）：\n\n{result['content']}"
    )


@tool
def save_note(title: str, content: str, cover: str = "") -> str:
    """将整理好的 Markdown 笔记保存到当前用户的博客文章库中，可选传入 cover 作为封面图路径。"""
    user_id = _current_user_id.get()
    if not user_id:
        return "保存失败：无法确定笔记归属。"

    saved = save_article_to_db(user_id=user_id, title=title, content=content, cover=cover)
    collector = _saved_notes_var.get()
    if collector is not None:
        collector.append(saved)

    return (
        f"笔记保存成功！\n"
        f"- ID: {saved['id']}\n"
        f"- 标题: {saved['title']}\n"
        f"- 封面: {saved['cover'] or '无'}\n"
        f"- 字符数: {saved['length']}"
    )


@tool
def list_my_notes(limit: int = 10) -> str:
    """查询当前用户最近已保存的笔记标题列表。"""
    user_id = _current_user_id.get()
    if not user_id:
        return "无法确定笔记归属。"

    db = SessionLocal()
    try:
        rows = (
            db.query(Article)
            .filter(Article.user_id == user_id)
            .order_by(Article.id.desc())
            .limit(max(1, min(limit, 30)))
            .all()
        )
        if not rows:
            return "当前还没有保存任何笔记。"
        lines = [f"- [ID:{r.id}] {r.title}" for r in rows]
        return "最近的笔记列表：\n" + "\n".join(lines)
    finally:
        db.close()


@tool
def get_note_detail(article_id: int) -> str:
    """根据文章 ID 读取当前用户某篇已保存博客/笔记的标题、封面和正文内容。"""
    user_id = _current_user_id.get()
    if not user_id:
        return "无法确定笔记归属。"

    db = SessionLocal()
    try:
        article = (
            db.query(Article)
            .filter(Article.id == article_id, Article.user_id == user_id)
            .first()
        )
        if not article:
            return f"未找到 ID 为 {article_id} 的文章。"
        body = article.content or ""
        if len(body) > MAX_CONTENT_CHARS:
            body = body[:MAX_CONTENT_CHARS] + "\n\n...[正文过长已截断]"
        return (
            f"文章 ID：{article.id}\n"
            f"标题：{article.title}\n"
            f"封面：{article.cover or '无'}\n\n"
            f"正文内容：\n\n{body}"
        )
    finally:
        db.close()


@tool
def update_note(article_id: int, title: str = "", content: str = "", cover: str = "") -> str:
    """更新当前用户已有的博客文章（传入要修改的 title、content 或 cover，空字符串表示保持原值）。"""
    user_id = _current_user_id.get()
    if not user_id:
        return "更新失败：无法确定笔记归属。"

    updated = update_article_in_db(
        user_id=user_id,
        article_id=article_id,
        title=title,
        content=content,
        cover=cover,
    )
    if not updated:
        return f"更新失败：未找到 ID 为 {article_id} 的文章。"

    collector = _saved_notes_var.get()
    if collector is not None:
        collector.append(updated)

    return (
        f"文章更新成功！\n"
        f"- ID: {updated['id']}\n"
        f"- 标题: {updated['title']}\n"
        f"- 封面: {updated['cover'] or '无'}\n"
        f"- 字符数: {updated['length']}"
    )


def _build_optional_search_tool():
    tavily_key = os.getenv("TAVILY_API_KEY", "").strip()
    if not tavily_key or tavily_key == "placeholder" or tavily_key.startswith("tvly-your-"):
        return None

    from tavily import TavilyClient

    client = TavilyClient(api_key=tavily_key)

    @tool
    def web_search(query: str) -> str:
        """使用 Tavily 联网搜索补充信息。"""
        res = client.search(query=query, max_results=3)
        results = res.get("results", [])
        if not results:
            return "未搜索到相关结果。"
        return "\n\n".join(
            f"标题：{item.get('title', '')}\n链接：{item.get('url', '')}\n摘要：{item.get('content', '')}"
            for item in results
        )

    return web_search


def _resolve_llm_config() -> tuple[str, str, str]:
    """按优先级解析兼容 OpenAI 协议的模型配置（OpenAI/DeepSeek/DashScope）。"""
    candidates = [
        (
            os.getenv("OPENAI_API_KEY", ""),
            os.getenv("OPENAI_BASE_URL", "https://api.deepseek.com/v1"),
            os.getenv("OPENAI_MODEL", "deepseek-chat"),
        ),
        (
            os.getenv("DEEPSEEK_API_KEY", ""),
            os.getenv("DEEPSEEK_BASE_URL", "https://api.deepseek.com/v1"),
            os.getenv("DEEPSEEK_MODEL", "deepseek-chat"),
        ),
        (
            os.getenv("DASHSCOPE_API_KEY", ""),
            "https://dashscope.aliyuncs.com/compatible-mode/v1",
            os.getenv("DASHSCOPE_MODEL", "qwen-max"),
        ),
    ]
    for api_key, base_url, model in candidates:
        key = api_key.strip()
        if key and key != "placeholder" and not key.startswith("sk-your-"):
            return key, base_url, model
    return "", "", ""


def _extract_chunk_text(chunk: Any) -> str:
    content = getattr(chunk, "content", "")
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for block in content:
            if isinstance(block, dict) and block.get("type") == "text":
                parts.append(block.get("text", ""))
            elif isinstance(block, str):
                parts.append(block)
        return "".join(parts)
    return ""


class CrawlerNoteService:
    """爬虫 Agent 保存为笔记专属服务。"""

    def __init__(self) -> None:
        self._memory = MemorySaver()
        self._agent = None
        self._model_name = ""
        self._tool_names: list[str] = []

    def _ensure_agent(self):
        if self._agent is not None:
            return self._agent

        api_key, base_url, model = _resolve_llm_config()
        if not api_key:
            raise RuntimeError(
                "未配置可用的大模型 API Key（请在 .env 中配置 OPENAI_API_KEY、DEEPSEEK_API_KEY 或 DASHSCOPE_API_KEY）"
            )

        llm = ChatOpenAI(
            model=model,
            api_key=api_key,
            base_url=base_url,
            temperature=0.2,
            streaming=True,
        )

        tools = [extract_webpage_content, save_note, list_my_notes]
        search_tool = _build_optional_search_tool()
        if search_tool is not None:
            tools.append(search_tool)

        self._agent = create_react_agent(
            model=llm,
            tools=tools,
            checkpointer=self._memory,
            prompt=SYSTEM_PROMPT,
        )
        self._model_name = model
        self._tool_names = [t.name for t in tools]
        logger.info("CrawlerNoteService Agent 初始化完成 (model=%s, tools=%s)", model, self._tool_names)
        return self._agent

    def get_status(self) -> dict[str, Any]:
        api_key, base_url, model = _resolve_llm_config()
        base_tools = ["extract_webpage_content", "save_note", "list_my_notes"]
        if _build_optional_search_tool() is not None:
            base_tools.append("web_search")

        return {
            "service": "Crawler-to-Note Agent Service",
            "status": "ready" if api_key else "needs_api_key",
            "llm_configured": bool(api_key),
            "model": model or None,
            "base_url": base_url or None,
            "tools": self._tool_names or base_tools,
            "features": [
                "网页正文提取（微信公众号使用外部 RPA）",
                "LangGraph ReAct Agent 智能提炼",
                "自动保存 Markdown 笔记到博客文章库",
                "SSE 流式输出与工具调用状态推送",
            ],
        }

    def extract_and_optionally_save(
        self,
        url: str,
        user_id: int | None = None,
        save: bool = False,
        custom_title: str | None = None,
    ) -> dict[str, Any]:
        """直接抓取网页内容；可选在不调用 LLM 的情况下直接保存原文为笔记。"""
        extracted = fetch_webpage(url)
        if not extracted["success"]:
            return extracted

        saved_article = None
        if save:
            if not user_id:
                return {"success": False, "error": "无法确定笔记归属"}
            title = (custom_title or extracted["title"]).strip()
            markdown_content = (
                f"> 原文链接：[{extracted['url']}]({extracted['url']})\n\n"
                f"{extracted['content']}"
            )
            saved_article = save_article_to_db(
                user_id=user_id,
                title=title,
                content=markdown_content,
                cover=extracted.get("cover", ""),
            )

        return {
            **extracted,
            "saved_article": saved_article,
        }

    async def stream_chat(
        self,
        message: str,
        user_id: int,
        thread_id: str | None = None,
    ) -> AsyncIterator[dict[str, Any]]:
        """流式执行爬虫笔记 Agent，逐事件产出 SSE payload。"""
        agent = self._ensure_agent()
        effective_thread = f"crawler_note_user_{user_id}" + (f":{thread_id[:128]}" if thread_id else "")

        saved_notes: list[dict[str, Any]] = []
        emitted_note_count = 0

        with bind_note_request_context(user_id, saved_notes, budget_sec=AGENT_BUDGET_SEC):
            try:
                async with asyncio.timeout(AGENT_BUDGET_SEC):
                    async for event in agent.astream_events(
                        {"messages": [{"role": "user", "content": message}]},
                        config={"configurable": {"thread_id": effective_thread}, "recursion_limit": 12},
                        version="v2",
                    ):
                        kind = event.get("event")

                        if kind == "on_chat_model_stream":
                            text = _extract_chunk_text(event["data"]["chunk"])
                            if text:
                                yield {"type": "text", "content": text}

                        elif kind == "on_tool_start":
                            yield {"type": "tool_start", "tool": event.get("name", "unknown")}

                        elif kind == "on_tool_end":
                            yield {"type": "tool_end", "tool": event.get("name", "unknown")}
                            while emitted_note_count < len(saved_notes):
                                yield {"type": "note_saved", "article": saved_notes[emitted_note_count]}
                                emitted_note_count += 1
            except TimeoutError:
                yield {"type": "error", "content": "本轮任务超过 120 秒，已停止。已保存的笔记不会撤销。"}


_crawler_note_service: CrawlerNoteService | None = None


def get_crawler_note_service() -> CrawlerNoteService:
    global _crawler_note_service
    if _crawler_note_service is None:
        _crawler_note_service = CrawlerNoteService()
    return _crawler_note_service
