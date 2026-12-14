"""Deep Research Agent Example.

This module demonstrates building a research agent using the deepagents package
with custom tools for web search and strategic thinking.
"""

from .prompts import (
    RESEARCHER_INSTRUCTIONS,
    RESEARCH_WORKFLOW_INSTRUCTIONS,
    SUBAGENT_DELEGATION_INSTRUCTIONS,
    RAG_AGENT_INSTRUCTIONS,
    ECHARTS_SPEC_INSTRUCTIONS,
    ORCHESTRATOR_INSTRUCTIONS,
    WEB_AGENT_INSTRUCTIONS,
    CREATOR_AGENT_INSTRUCTIONS,
)
from .tools import tavily_search, think_tool

__all__ = [
    "tavily_search",
    "think_tool",
    "RESEARCHER_INSTRUCTIONS",
    "RESEARCH_WORKFLOW_INSTRUCTIONS",
    "SUBAGENT_DELEGATION_INSTRUCTIONS",
    "RAG_AGENT_INSTRUCTIONS",
    "ECHARTS_SPEC_INSTRUCTIONS",
    "ORCHESTRATOR_INSTRUCTIONS",
    "WEB_AGENT_INSTRUCTIONS",
    "CREATOR_AGENT_INSTRUCTIONS",
]