import asyncio
import json
import logging
import sys
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

# deep-research-agent 目录名带连字符，无法直接 import，需要加到 sys.path
_deep_agent_root = Path(__file__).resolve().parent.parent / "agent" / "deep-research-agent"
if str(_deep_agent_root) not in sys.path:
    sys.path.insert(0, str(_deep_agent_root))

from agents.mainagent.agent import AgentService, _extract_text
from agents.mainagent.config import Settings, _resolve_llm_env
from agents.mainagent.factory import AGENT_ROSTER, TOOL_TO_AGENT
from services.crawler_note_service import bind_note_request_context
from utils.owner import get_owner_id

logger = logging.getLogger(__name__)

router = APIRouter()

_agent_service: AgentService | None = None
_WORKBENCH_BUDGET_SEC = 240.0
_KNOWN_SUBAGENTS = {a["id"] for a in AGENT_ROSTER if a["kind"] == "subagent"}


def get_agent_service() -> AgentService:
    global _agent_service
    if _agent_service is None:
        config = Settings.from_env()
        _agent_service = AgentService(config)
        _agent_service.init()
        logger.info("Personal Multi-Agent Workbench 初始化完成")
    return _agent_service


class ChatRequest(BaseModel):
    message: str
    thread_id: str | None = None
    user_id: str | int | None = None


def _sse(payload: dict[str, Any]) -> str:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"


def _parse_subagent_invocation(tool_input: Any) -> tuple[str, str]:
    """从 deepagents 的 task 工具输入中解析目标子代理名称和精简任务描述。"""
    data = tool_input
    if isinstance(data, str):
        try:
            data = json.loads(data)
        except ValueError:
            data = {"description": data}
    if not isinstance(data, dict):
        return "research-agent", ""

    raw_agent = (
        data.get("subagent_type")
        or data.get("subagent")
        or data.get("agent")
        or data.get("name")
        or ""
    )
    agent_id = str(raw_agent).strip()
    if agent_id not in _KNOWN_SUBAGENTS:
        agent_id = "research-agent"

    raw_task = (
        data.get("description")
        or data.get("prompt")
        or data.get("task")
        or ""
    )
    summary = " ".join(str(raw_task).split())
    if len(summary) > 72:
        summary = summary[:72] + "…"
    return agent_id, summary


def _resolve_tool_owner(tool_name: str, active_subagents: dict[str, str]) -> str:
    if tool_name in TOOL_TO_AGENT:
        return TOOL_TO_AGENT[tool_name]
    if active_subagents:
        return next(reversed(active_subagents.values()))
    return "orchestrator"


@router.get("/status")
def ai_status():
    """返回「1 + 3」多 Agent 工作台的团队信息与模型配置状态。"""
    api_key, model, base_url = _resolve_llm_env()
    return {
        "service": "Personal Multi-Agent Workbench",
        "status": "ready" if api_key else "needs_api_key",
        "llm_configured": bool(api_key),
        "model": model or None,
        "base_url": base_url or None,
        "agents": AGENT_ROSTER,
    }


@router.post("/chat")
async def chat(
    request: ChatRequest,
    owner_id: int = Depends(get_owner_id),
):
    effective_thread = f"workbench_user_{owner_id}" + (
        f":{request.thread_id.strip()[:128]}"
        if request.thread_id and request.thread_id.strip()
        else ""
    )

    async def generator():
        saved_notes: list[dict[str, Any]] = []
        emitted_note_count = 0
        active_subagents: dict[str, str] = {}

        yield _sse({
            "type": "agent_start",
            "agent": "orchestrator",
            "task": "分析需求并规划协作分工",
        })

        try:
            agent = get_agent_service()
            with bind_note_request_context(owner_id, saved_notes, budget_sec=_WORKBENCH_BUDGET_SEC):
                async with asyncio.timeout(_WORKBENCH_BUDGET_SEC):
                    async for event in agent.stream(request.message, thread_id=effective_thread):
                        kind = event.get("event")

                        if kind == "on_chat_model_stream":
                            if active_subagents:
                                continue
                            chunk = event["data"]["chunk"]
                            text = _extract_text(chunk)
                            if text:
                                yield _sse({"type": "text", "content": text})

                        elif kind == "on_tool_start":
                            tool_name = event.get("name", "unknown")
                            run_id = str(event.get("run_id") or "")
                            if tool_name == "task":
                                subagent_id, task_summary = _parse_subagent_invocation(
                                    event.get("data", {}).get("input")
                                )
                                active_subagents[run_id] = subagent_id
                                yield _sse({
                                    "type": "agent_start",
                                    "agent": subagent_id,
                                    "task": task_summary,
                                    "run_id": run_id,
                                })
                            else:
                                owner_agent = _resolve_tool_owner(tool_name, active_subagents)
                                yield _sse({
                                    "type": "tool_start",
                                    "tool": tool_name,
                                    "agent": owner_agent,
                                })

                        elif kind == "on_tool_end":
                            tool_name = event.get("name", "unknown")
                            run_id = str(event.get("run_id") or "")
                            if tool_name == "task":
                                subagent_id = active_subagents.pop(run_id, None)
                                if not subagent_id:
                                    subagent_id, _ = _parse_subagent_invocation(
                                        event.get("data", {}).get("input")
                                    )
                                yield _sse({
                                    "type": "agent_end",
                                    "agent": subagent_id,
                                    "run_id": run_id,
                                })
                            else:
                                owner_agent = _resolve_tool_owner(tool_name, active_subagents)
                                yield _sse({
                                    "type": "tool_end",
                                    "tool": tool_name,
                                    "agent": owner_agent,
                                })

                            while emitted_note_count < len(saved_notes):
                                yield _sse({
                                    "type": "note_saved",
                                    "article": saved_notes[emitted_note_count],
                                })
                                emitted_note_count += 1

            while emitted_note_count < len(saved_notes):
                yield _sse({
                    "type": "note_saved",
                    "article": saved_notes[emitted_note_count],
                })
                emitted_note_count += 1

        except TimeoutError:
            yield _sse({
                "type": "error",
                "content": "本轮协作任务超过 240 秒，已停止。已保存的文章不会撤销。",
            })
        except Exception as exc:
            logger.exception("AI Workbench stream failed")
            yield _sse({"type": "error", "content": str(exc) or "服务异常，请稍后重试。"})
        finally:
            for lingering_run_id, lingering_agent in list(active_subagents.items()):
                yield _sse({
                    "type": "agent_end",
                    "agent": lingering_agent,
                    "run_id": lingering_run_id,
                })
            yield _sse({"type": "agent_end", "agent": "orchestrator"})
            yield "data: [DONE]\n\n"

    return StreamingResponse(
        generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )
