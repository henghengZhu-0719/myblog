import React, { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Globe,
  Search,
  PenTool,
  Sparkles,
  Plus,
  CheckCircle2,
  Loader2,
  ExternalLink,
  FileEdit,
  ChevronDown,
  BarChart3,
} from 'lucide-react';
import ChatInput from './ChatInput';
import RichMarkdown from './RichMarkdown';
import { Button } from './ui';
import { getAiWorkbenchStatus } from '../api';
import './AIChat.css';

const DEFAULT_ROSTER = [
  { id: 'orchestrator', name: '主控管家', role: '统筹规划、意图拆解与结果汇总', kind: 'main' },
  { id: 'web-agent', name: '网页抓取', role: '公众号/网页正文提取与图片本地化', kind: 'subagent' },
  { id: 'research-agent', name: '深度调研', role: '联网检索、资料核实与横向对比', kind: 'subagent' },
  { id: 'creator-agent', name: '内容创作', role: '笔记博客写作、入库更新与 ECharts 图表', kind: 'subagent' },
];

const AGENT_META = {
  orchestrator: { label: '主控管家', Icon: Sparkles },
  'web-agent': { label: '网页抓取', Icon: Globe },
  'research-agent': { label: '深度调研', Icon: Search },
  'creator-agent': { label: '内容创作', Icon: PenTool },
};

const TOOL_LABELS = {
  extract_webpage_content: '提取网页正文与图片',
  tavily_search: '联网检索资料',
  think_tool: '整理思路与规划',
  save_note: '保存文章到博客',
  update_note: '更新已有博客文章',
  list_my_notes: '查看最近文章列表',
  get_note_detail: '读取文章正文',
};

const QUICK_PROMPTS = [
  {
    title: '网页提炼并存博客',
    desc: '自动抓取链接正文与图片，排版整理后保存到博客库',
    prompt: '请帮我抓取这个网页，提炼成结构化 Markdown 笔记并保存到我的博客：',
    Icon: Globe,
    autoSend: false,
  },
  {
    title: '主题调研 + 数据图表',
    desc: '联网搜集资料，输出带交互式 ECharts 图表的对比分析',
    prompt: '帮我调研近两年主流开源前端框架（React、Vue、Svelte）的生态与适用场景对比，并用 ECharts 图表直观展示各维度评分。',
    Icon: BarChart3,
    autoSend: true,
  },
  {
    title: '润色或更新已有文章',
    desc: '查看我最近保存的文章，挑选一篇进行润色或补充结构',
    prompt: '先帮我列出最近保存的 5 篇博客文章，我想挑一篇来润色优化。',
    Icon: PenTool,
    autoSend: true,
  },
];

function createThreadId() {
  return `wb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function buildInitialAgentStates(roster) {
  const states = {};
  for (const agent of roster) {
    states[agent.id] = { status: 'idle', detail: agent.role };
  }
  return states;
}

function AIChat() {
  const [roster, setRoster] = useState(DEFAULT_ROSTER);
  const [workbenchStatus, setWorkbenchStatus] = useState(null);
  const [threadId, setThreadId] = useState(createThreadId);
  const [agentStates, setAgentStates] = useState(() => buildInitialAgentStates(DEFAULT_ROSTER));
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const messagesEndRef = useRef(null);
  const followLatest = useRef(true);
  const [showLatest, setShowLatest] = useState(false);

  useEffect(() => {
    getAiWorkbenchStatus()
      .then((res) => {
        setWorkbenchStatus(res.data);
        if (Array.isArray(res.data?.agents) && res.data.agents.length > 0) {
          setRoster(res.data.agents);
          setAgentStates(buildInitialAgentStates(res.data.agents));
        }
      })
      .catch(() => {
        setWorkbenchStatus(null);
      });
  }, []);

  const onChatScroll = (e) => {
    const el = e.currentTarget;
    followLatest.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100;
    setShowLatest(!followLatest.current);
  };

  const jumpLatest = () => {
    followLatest.current = true;
    setShowLatest(false);
    const el = messagesEndRef.current?.closest('.chat-scroll');
    if (el) el.scrollTop = el.scrollHeight;
  };

  useEffect(() => {
    const scroller = messagesEndRef.current?.closest('.chat-scroll');
    if (scroller && followLatest.current) scroller.scrollTop = scroller.scrollHeight;
  }, [messages, agentStates]);

  const handleNewChat = () => {
    if (isLoading) return;
    setMessages([]);
    setThreadId(createThreadId());
    setAgentStates(buildInitialAgentStates(roster));
    setShowLatest(false);
    followLatest.current = true;
  };

  const sendMessage = async (rawText) => {
    const userMessage = rawText.trim();
    if (!userMessage || isLoading) return;

    setInput('');
    setMessages((prev) => [
      ...prev,
      { role: 'user', content: userMessage },
      { role: 'ai', content: '', trace: [], savedArticles: [] },
    ]);
    setAgentStates(buildInitialAgentStates(roster));
    followLatest.current = true;
    setShowLatest(false);
    setIsLoading(true);

    const updateLastAi = (updater) => {
      setMessages((prev) => {
        if (prev.length === 0) return prev;
        const next = [...prev];
        const last = next[next.length - 1];
        if (!last || last.role !== 'ai') return prev;
        next[next.length - 1] = updater({ ...last });
        return next;
      });
    };

    try {
      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: userMessage, thread_id: threadId }),
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(errText || `HTTP ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let aiText = '';
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';

        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith('data: ')) continue;
          const dataStr = line.slice(6).trim();
          if (!dataStr || dataStr === '[DONE]') continue;

          try {
            const data = JSON.parse(dataStr);

            if (data.type === 'text' && data.content) {
              aiText += data.content;
              updateLastAi((last) => {
                last.content = aiText;
                return last;
              });
            } else if (data.type === 'agent_start') {
              const agentId = data.agent || 'orchestrator';
              const detail = data.task || (AGENT_META[agentId]?.label ? '正在处理任务…' : '执行中…');
              setAgentStates((prev) => ({
                ...prev,
                [agentId]: { status: 'running', detail },
              }));
              if (agentId !== 'orchestrator') {
                updateLastAi((last) => {
                  last.trace = [
                    ...(last.trace || []),
                    {
                      id: data.run_id || `agent-${agentId}-${Date.now()}`,
                      kind: 'agent',
                      agent: agentId,
                      label: `委派 ${AGENT_META[agentId]?.label || agentId}`,
                      detail,
                      status: 'running',
                    },
                  ];
                  return last;
                });
              }
            } else if (data.type === 'agent_end') {
              const agentId = data.agent || 'orchestrator';
              setAgentStates((prev) => {
                const current = prev[agentId];
                if (!current || current.status === 'idle') return prev;
                return {
                  ...prev,
                  [agentId]: { status: 'done', detail: '本轮已完成' },
                };
              });
              if (agentId !== 'orchestrator') {
                updateLastAi((last) => {
                  const trace = [...(last.trace || [])];
                  for (let i = trace.length - 1; i >= 0; i -= 1) {
                    const item = trace[i];
                    if (
                      item.kind === 'agent' &&
                      item.status === 'running' &&
                      ((data.run_id && item.id === data.run_id) || item.agent === agentId)
                    ) {
                      trace[i] = { ...item, status: 'done' };
                      break;
                    }
                  }
                  last.trace = trace;
                  return last;
                });
              }
            } else if (data.type === 'tool_start') {
              const agentId = data.agent || 'orchestrator';
              const toolLabel = TOOL_LABELS[data.tool] || data.tool;
              setAgentStates((prev) => ({
                ...prev,
                [agentId]: { status: 'running', detail: toolLabel },
              }));
              updateLastAi((last) => {
                last.trace = [
                  ...(last.trace || []),
                  {
                    id: `tool-${data.tool}-${Date.now()}-${Math.random()}`,
                    kind: 'tool',
                    agent: agentId,
                    tool: data.tool,
                    label: toolLabel,
                    status: 'running',
                  },
                ];
                return last;
              });
            } else if (data.type === 'tool_end') {
              updateLastAi((last) => {
                const trace = [...(last.trace || [])];
                for (let i = trace.length - 1; i >= 0; i -= 1) {
                  if (trace[i].kind === 'tool' && trace[i].tool === data.tool && trace[i].status === 'running') {
                    trace[i] = { ...trace[i], status: 'done' };
                    break;
                  }
                }
                last.trace = trace;
                return last;
              });
            } else if (data.type === 'note_saved' && data.article) {
              updateLastAi((last) => {
                const existing = last.savedArticles || [];
                const duplicate = existing.some(
                  (a) => a.id === data.article.id && a.action === data.article.action
                );
                if (!duplicate) {
                  last.savedArticles = [...existing, data.article];
                }
                return last;
              });
            } else if (data.type === 'error' && data.content) {
              aiText += (aiText ? '\n\n' : '') + `> ⚠️ ${data.content}`;
              updateLastAi((last) => {
                last.content = aiText;
                return last;
              });
            }
          } catch (err) {
            console.error('Failed to parse SSE data:', err, dataStr);
          }
        }
      }
    } catch (error) {
      console.error('Chat error:', error);
      setMessages((prev) => {
        const next = [...prev];
        next.pop();
        return [...next, { role: 'error', content: `请求失败：${error.message || '请稍后重试。'}` }];
      });
      setAgentStates(buildInitialAgentStates(roster));
    } finally {
      setIsLoading(false);
    }
  };

  const handleSend = (e) => {
    e.preventDefault();
    sendMessage(input);
  };

  const handleQuickPrompt = (item) => {
    if (isLoading) return;
    if (item.autoSend) {
      sendMessage(item.prompt);
    } else {
      setInput(item.prompt);
    }
  };

  return (
    <div className="card chat-shell workbench-shell">
      <div className="workbench-header">
        <div className="workbench-title-group">
          <h2>AI 创作工作台</h2>
          {workbenchStatus && (
            <span className={`workbench-badge ${workbenchStatus.llm_configured ? '' : 'warning'}`}>
              {workbenchStatus.llm_configured
                ? `1+3 协同 · ${workbenchStatus.model}`
                : '待配置模型 Key'}
            </span>
          )}
        </div>
        <div className="workbench-actions">
          <button
            type="button"
            className="secondary-button workbench-new-btn"
            onClick={handleNewChat}
            disabled={isLoading || messages.length === 0}
          >
            <Plus size={15} aria-hidden="true" /> 新建对话
          </button>
          <Link className="workbench-note-link" to="/crawler-note">
            <Globe size={16} aria-hidden="true" /> 网页笔记
          </Link>
        </div>
      </div>

      {/* 仿 Marvis 的「1 + 3」Agent 工位状态栏 */}
      <div className="agent-station-bar" aria-label="多 Agent 协作工位状态">
        {roster.map((agent) => {
          const state = agentStates[agent.id] || { status: 'idle', detail: agent.role };
          const meta = AGENT_META[agent.id] || { label: agent.name, Icon: Sparkles };
          const IconComp = meta.Icon;
          const statusText =
            state.status === 'running'
              ? state.detail
              : state.status === 'done'
              ? '本轮已完成'
              : agent.role;
          return (
            <div
              key={agent.id}
              className={`agent-station ${state.status}`}
              title={`${agent.name}：${statusText}`}
            >
              <span className="agent-station-icon" aria-hidden="true">
                <IconComp size={15} />
              </span>
              <div className="agent-station-meta">
                <div className="agent-station-top">
                  <span className="agent-station-name">{agent.name}</span>
                  <span className="agent-station-dot" aria-hidden="true" />
                </div>
                <div className="agent-station-status">{statusText}</div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="chat-scroll" onScroll={onChatScroll} role="log" aria-label="对话消息">
        {messages.length === 0 ? (
          <div className="workbench-empty">
            <h3>丢链接、查资料、写博客，一个入口搞定</h3>
            <p>
              主控管家会自动协调网页抓取、深度调研与内容创作三个专项 Agent，支持直接保存/更新博客与交互式 ECharts 图表。
            </p>
            <div className="workbench-quick-grid">
              {QUICK_PROMPTS.map((item) => {
                const IconComp = item.Icon;
                return (
                  <button
                    key={item.title}
                    type="button"
                    className="workbench-quick-card"
                    onClick={() => handleQuickPrompt(item)}
                  >
                    <strong>
                      <IconComp size={15} aria-hidden="true" /> {item.title}
                    </strong>
                    <span>{item.desc}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const isLastAi = idx === messages.length - 1 && msg.role === 'ai';
            return (
              <div key={idx} className="workbench-msg-row">
                {msg.role === 'user' ? (
                  <div className="workbench-msg-user">{msg.content}</div>
                ) : msg.role === 'error' ? (
                  <div className="workbench-msg-error">{msg.content}</div>
                ) : (
                  <div className="workbench-msg-ai">
                    {msg.trace && msg.trace.length > 0 && (
                      <details className="workbench-trace" open={isLastAi && isLoading}>
                        <summary className="workbench-trace-summary">
                          <span className="workbench-trace-summary-left">
                            {msg.trace.some((t) => t.status === 'running') ? (
                              <Loader2 size={14} className="ui-spinner" aria-hidden="true" />
                            ) : (
                              <CheckCircle2 size={14} aria-hidden="true" />
                            )}
                            <span>
                              {msg.trace.some((t) => t.status === 'running')
                                ? `多 Agent 协作中（已完成 ${msg.trace.filter((t) => t.status === 'done').length}/${msg.trace.length} 步）`
                                : `多 Agent 协作完成（共 ${msg.trace.length} 步）`}
                            </span>
                          </span>
                          <ChevronDown size={14} aria-hidden="true" />
                        </summary>
                        <div className="workbench-trace-list">
                          {msg.trace.map((step) => (
                            <div key={step.id} className={`workbench-trace-item ${step.status}`}>
                              {step.status === 'running' ? (
                                <Loader2 size={13} className="ui-spinner" aria-hidden="true" />
                              ) : (
                                <CheckCircle2 size={13} aria-hidden="true" />
                              )}
                              <span className="workbench-trace-tag">
                                {AGENT_META[step.agent]?.label || step.agent}
                              </span>
                              <span>
                                {step.label}
                                {step.detail ? `：${step.detail}` : ''}
                              </span>
                            </div>
                          ))}
                        </div>
                      </details>
                    )}

                    {(msg.content || (isLastAi && isLoading)) && (
                      <div className="workbench-bubble">
                        {msg.content ? (
                          <div className="markdown-content" style={{ margin: 0 }}>
                            <RichMarkdown streaming={isLastAi && isLoading}>
                              {msg.content}
                            </RichMarkdown>
                          </div>
                        ) : (
                          <span style={{ color: 'var(--text-secondary)', fontSize: '14px' }}>
                            主控管家正在协调任务…
                          </span>
                        )}
                      </div>
                    )}

                    {msg.savedArticles && msg.savedArticles.length > 0 && (
                      <div className="workbench-articles">
                        {msg.savedArticles.map((art) => (
                          <div key={`${art.id}-${art.action || 'created'}`} className="workbench-article-card">
                            {art.cover && (
                              <img
                                src={art.cover}
                                alt={art.title}
                                className="workbench-article-cover"
                              />
                            )}
                            <div className="workbench-article-info">
                              <span className="workbench-article-badge">
                                <CheckCircle2 size={12} aria-hidden="true" />
                                {art.action === 'updated' ? '已更新博客文章' : '已保存到博客库'}
                              </span>
                              <div className="workbench-article-title" title={art.title}>
                                {art.title}
                              </div>
                            </div>
                            <div className="workbench-article-actions">
                              <Link to={`/article/${art.id}`} className="workbench-article-link">
                                <ExternalLink size={13} aria-hidden="true" /> 查看
                              </Link>
                              <Link to={`/edit/${art.id}`} className="workbench-article-link secondary">
                                <FileEdit size={13} aria-hidden="true" /> 编辑
                              </Link>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {showLatest && (
        <button type="button" className="chat-latest secondary-button" onClick={jumpLatest}>
          回到最新消息 ↓
        </button>
      )}

      <form onSubmit={handleSend} className="chat-composer">
        <ChatInput
          value={input}
          onChange={setInput}
          label="AI 创作工作台输入"
          placeholder="输入问题、粘贴网页链接，或让我写文章并生成 ECharts 图表…"
          disabled={isLoading}
        />
        <Button type="submit" busy={isLoading} disabled={!input.trim()}>
          发送
        </Button>
      </form>
    </div>
  );
}

export default AIChat;
