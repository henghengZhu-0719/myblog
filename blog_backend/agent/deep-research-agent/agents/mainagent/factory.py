"""
Agent 工厂模块。

负责把模型、工具、prompt、子 agent 等零件装配成一个完整的「1 + 3」多 Agent 工作台：
- 主控管家（orchestrator）：意图理解、任务拆解与跨子代理调度
- web-agent：网页/公众号抓取与图片本地化
- research-agent：Tavily 深度联网调研与分析
- creator-agent：笔记提炼、博客写作/更新入库与 ECharts 可视化
"""

from datetime import datetime
from pathlib import Path
import sys

from langsmith import traceable
from langchain_openai import ChatOpenAI
from deepagents import create_deep_agent
from deepagents.backends import FilesystemBackend
from langgraph.checkpoint.memory import MemorySaver

_BACKEND_DIR = Path(__file__).resolve().parents[4]
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from services.crawler_note_service import (
    extract_webpage_content,
    save_note,
    update_note,
    list_my_notes,
    get_note_detail,
)
from agents.research_agent import (
    tavily_search,
    think_tool,
    RESEARCHER_INSTRUCTIONS,
    ECHARTS_SPEC_INSTRUCTIONS,
    ORCHESTRATOR_INSTRUCTIONS,
    WEB_AGENT_INSTRUCTIONS,
    CREATOR_AGENT_INSTRUCTIONS,
)
from .config import Settings

AGENT_ROSTER: list[dict[str, str]] = [
    {
        "id": "orchestrator",
        "name": "主控管家",
        "role": "统筹规划、意图拆解与结果汇总",
        "kind": "main",
    },
    {
        "id": "web-agent",
        "name": "网页抓取",
        "role": "公众号/网页正文提取与图片本地化",
        "kind": "subagent",
    },
    {
        "id": "research-agent",
        "name": "深度调研",
        "role": "联网检索、资料核实与横向对比",
        "kind": "subagent",
    },
    {
        "id": "creator-agent",
        "name": "内容创作",
        "role": "笔记博客写作、入库更新与 ECharts 图表",
        "kind": "subagent",
    },
]

TOOL_TO_AGENT: dict[str, str] = {
    "extract_webpage_content": "web-agent",
    "tavily_search": "research-agent",
    "save_note": "creator-agent",
    "update_note": "creator-agent",
    "list_my_notes": "creator-agent",
    "get_note_detail": "creator-agent",
}


class ResearchAgentFactory:
    """「1 + 3」个人创作与研究多 Agent 工厂。"""

    @staticmethod
    def build_main_prompt(config: Settings) -> str:
        """组装主控管家的系统提示词。"""
        current_date = datetime.now().strftime("%Y-%m-%d")
        return ORCHESTRATOR_INSTRUCTIONS.format(
            date=current_date,
            max_concurrent_research_units=config.max_concurrent_research_units,
            max_researcher_iterations=config.max_researcher_iterations,
            echarts_spec=ECHARTS_SPEC_INSTRUCTIONS,
        )

    @staticmethod
    def build_web_sub_agent(config: Settings) -> dict:
        """构建 web-agent（网页抓取专家）子代理配置。"""
        current_date = datetime.now().strftime("%Y-%m-%d")
        return {
            "name": "web-agent",
            "description": (
                "抓取指定网页或微信公众号文章的正文标题、Markdown 内容，"
                "并自动下载保存图片到本地 /api/uploads/notes/ 目录。"
            ),
            "system_prompt": WEB_AGENT_INSTRUCTIONS.format(date=current_date),
            "tools": [extract_webpage_content],
        }

    @staticmethod
    def build_research_sub_agent(config: Settings) -> dict:
        """构建 research-agent（深度调研专家）子代理配置。"""
        current_date = datetime.now().strftime("%Y-%m-%d")
        return {
            "name": "research-agent",
            "description": (
                "联网搜索与深度资料调研专家，用于查最新资讯、多源资料汇总或技术/产品对比。"
                "每次委派聚焦一个明确主题。"
            ),
            "system_prompt": RESEARCHER_INSTRUCTIONS.format(date=current_date),
            "tools": [tavily_search, think_tool],
        }

    @staticmethod
    def build_creator_sub_agent(config: Settings) -> dict:
        """构建 creator-agent（内容创作与可视化专家）子代理配置。"""
        current_date = datetime.now().strftime("%Y-%m-%d")
        return {
            "name": "creator-agent",
            "description": (
                "内容创作、笔记提炼、博客写作/润色/更新、ECharts 图表制作以及文章库读写专家。"
                "当需要整理成笔记或博客、查看或修改已有文章、或保存到博客库时委派给它。"
            ),
            "system_prompt": CREATOR_AGENT_INSTRUCTIONS.format(
                date=current_date,
                echarts_spec=ECHARTS_SPEC_INSTRUCTIONS,
            ),
            "tools": [save_note, update_note, list_my_notes, get_note_detail],
        }

    @staticmethod
    @traceable
    def create(config: Settings):
        """创建并返回一个完整的「1 + 3」多 Agent 实例（带多轮对话记忆）。"""
        return create_deep_agent(
            model=ChatOpenAI(
                model=config.model,
                api_key=config.api_key,
                base_url=config.base_url,
                extra_body={"thinking": {"type": "disabled"}},
            ),
            tools=[think_tool],
            system_prompt=ResearchAgentFactory.build_main_prompt(config),
            subagents=[
                ResearchAgentFactory.build_web_sub_agent(config),
                ResearchAgentFactory.build_research_sub_agent(config),
                ResearchAgentFactory.build_creator_sub_agent(config),
            ],
            checkpointer=MemorySaver(),
            backend=FilesystemBackend(
                root_dir=config.agent_root
            ),
        )
