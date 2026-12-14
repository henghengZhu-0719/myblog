"""
配置管理模块。

从环境变量中读取并校验 agent 运行所需的配置。
所有的 env 变量统一在这里处理，不散落在其他模块里。
"""

import os
from dataclasses import dataclass
from pathlib import Path
from dotenv import load_dotenv

_AGENT_ROOT_DEFAULT = Path(__file__).resolve().parents[2]
_BACKEND_DIR = _AGENT_ROOT_DEFAULT.parent.parent
load_dotenv(_BACKEND_DIR.parent / ".env")
load_dotenv(_BACKEND_DIR / ".env")


def _resolve_llm_env() -> tuple[str, str, str | None]:
    """按优先级解析兼容 OpenAI 协议的模型配置（OPENAI -> DEEPSEEK -> DASHSCOPE）。"""
    candidates = [
        (
            os.getenv("OPENAI_API_KEY", ""),
            os.getenv("OPENAI_MODEL", "deepseek-chat"),
            os.getenv("OPENAI_BASE_URL") or "https://api.deepseek.com/v1",
        ),
        (
            os.getenv("DEEPSEEK_API_KEY", ""),
            os.getenv("DEEPSEEK_MODEL", "deepseek-chat"),
            os.getenv("DEEPSEEK_BASE_URL") or "https://api.deepseek.com/v1",
        ),
        (
            os.getenv("DASHSCOPE_API_KEY", ""),
            os.getenv("DASHSCOPE_MODEL", "qwen-max"),
            "https://dashscope.aliyuncs.com/compatible-mode/v1",
        ),
    ]
    for api_key, model, base_url in candidates:
        key = api_key.strip()
        if key and key != "placeholder" and not key.startswith("sk-your-"):
            return key, (model.strip() or "deepseek-chat"), (base_url.strip() if base_url else None)
    return "", "", None


@dataclass
class Settings:
    """应用配置，所有可调参数集中管理。

    字段说明：
        model: 模型名称（如 gpt-4o、deepseek-chat）
        api_key: API 密钥
        base_url: API 地址（OpenAI 官方或兼容地址）
        agent_root: 虚拟文件系统的根目录
        recursion_limit: LangGraph 最大递归深度（防跑飞）
        max_concurrent_research_units: 并行研究子 agent 数量上限
        max_researcher_iterations: 研究子 agent 最大迭代轮次
        memory_enabled: 是否启用记忆系统
        memory_storage_path: 记忆存储路径
    """
    model: str
    api_key: str
    base_url: str | None = None
    agent_root: str = str(_AGENT_ROOT_DEFAULT)
    recursion_limit: int = 150
    max_concurrent_research_units: int = 3
    max_researcher_iterations: int = 3
    memory_enabled: bool = True
    memory_storage_path: str = "./memory_data"

    @classmethod
    def from_env(cls) -> "Settings":
        """从环境变量构造配置，缺失必填项时直接报错。"""
        api_key, model, base_url = _resolve_llm_env()
        if not api_key:
            raise ValueError(
                "未配置可用的大模型 API Key（请在 .env 中配置 OPENAI_API_KEY、DEEPSEEK_API_KEY 或 DASHSCOPE_API_KEY）"
            )

        return cls(
            model=model,
            api_key=api_key,
            base_url=base_url,
            agent_root=os.getenv("AGENT_ROOT", str(_AGENT_ROOT_DEFAULT)),
            recursion_limit=int(os.getenv("RECURSION_LIMIT", "150")),
            max_concurrent_research_units=int(os.getenv("MAX_CONCURRENT_RESEARCH_UNITS", "3")),
            max_researcher_iterations=int(os.getenv("MAX_RESEARCHER_ITERATIONS", "3")),
            memory_enabled=os.getenv("MEMORY_ENABLED", "true").lower() == "true",
            memory_storage_path=os.getenv("MEMORY_STORAGE_PATH", "./memory_data"),
        )
