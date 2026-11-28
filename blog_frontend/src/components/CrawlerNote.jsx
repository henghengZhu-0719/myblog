import React, { useState, useEffect, useRef } from 'react';
import { Notice, PageState } from './ui';
import { Link } from 'react-router-dom';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Globe, Sparkles, Save, Send, Wrench, CheckCircle2, AlertCircle } from 'lucide-react';
import { getCrawlerNoteStatus, extractWebpageNote } from '../api';

function CrawlerNote() {
  const [status, setStatus] = useState(null);
  const [urlInput, setUrlInput] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [extractNotice, setExtractNotice] = useState(null);

  const [messages, setMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [activeTool, setActiveTool] = useState(null);
  const messagesEndRef = useRef(null);
  const followLatest = useRef(true);
  const [showLatest, setShowLatest] = useState(false);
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

  const token = localStorage.getItem('token');

  useEffect(() => {
    getCrawlerNoteStatus()
      .then((res) => setStatus(res.data))
      .catch(() => setStatus(null));
  }, []);

  useEffect(() => {
    const scroller = messagesEndRef.current?.closest('.chat-scroll');
    if (scroller && followLatest.current) scroller.scrollTop = scroller.scrollHeight;
  }, [messages, activeTool]);

  const sendAgentMessage = async (text) => {
    const trimmed = text.trim();
    if (!trimmed || isStreaming) return;
    if (!token) {
      setExtractNotice({ type: 'error', text: '请先登录后再使用网页转笔记功能。' });
      return;
    }

    setMessages((prev) => [
      ...prev,
      { role: 'user', content: trimmed },
      { role: 'ai', content: '', savedArticles: [] },
    ]);
    followLatest.current = true;
    setShowLatest(false);
    setIsStreaming(true);
    setActiveTool(null);

    try {
      const response = await fetch('/api/crawler-note/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ message: trimmed }),
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(errText || `HTTP ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const rawEvent of events) {
          if (!rawEvent.startsWith('data: ')) continue;
          const payloadStr = rawEvent.slice(6).trim();
          if (!payloadStr || payloadStr === '[DONE]') continue;

          try {
            const payload = JSON.parse(payloadStr);
            if (payload.type === 'text' && payload.content) {
              setMessages((prev) => {
                const updated = [...prev];
                const last = { ...updated[updated.length - 1] };
                last.content += payload.content;
                updated[updated.length - 1] = last;
                return updated;
              });
            } else if (payload.type === 'tool_start') {
              setActiveTool(payload.tool);
            } else if (payload.type === 'tool_end') {
              setActiveTool(null);
            } else if (payload.type === 'note_saved' && payload.article) {
              setMessages((prev) => {
                const updated = [...prev];
                const last = { ...updated[updated.length - 1] };
                last.savedArticles = [...(last.savedArticles || []), payload.article];
                updated[updated.length - 1] = last;
                return updated;
              });
            } else if (payload.type === 'error') {
              setMessages((prev) => {
                const updated = [...prev];
                const last = { ...updated[updated.length - 1] };
                last.content += `\n\n> ⚠️ ${payload.content}`;
                updated[updated.length - 1] = last;
                return updated;
              });
            }
          } catch (parseErr) {
            console.error('SSE parse error:', parseErr);
          }
        }
      }
    } catch (err) {
      setMessages((prev) => {
        const updated = [...prev];
        updated[updated.length - 1] = {
          role: 'error',
          content: `请求失败：${err.message}`,
        };
        return updated;
      });
    } finally {
      setIsStreaming(false);
      setActiveTool(null);
    }
  };

  const handleQuickAiSave = () => {
    const url = urlInput.trim();
    if (!url) return;
    const titleHint = customTitle.trim() ? `，标题使用「${customTitle.trim()}」` : '';
    sendAgentMessage(`请抓取这个网页内容，整理成结构化 Markdown 笔记并保存到我的博客${titleHint}：${url}`);
  };

  const handleDirectExtractSave = async () => {
    const url = urlInput.trim();
    if (!url) return;
    if (!token) {
      setExtractNotice({ type: 'error', text: '请先登录后再保存笔记。' });
      return;
    }

    setExtracting(true);
    setExtractNotice(null);
    try {
      const res = await extractWebpageNote({
        url,
        save: true,
        title: customTitle.trim() || undefined,
      });
      const saved = res.data.saved_article;
      const imgCount = res.data.image_count || 0;
      setExtractNotice({
        type: 'success',
        text: `已直接抓取并保存笔记「${saved.title}」${imgCount > 0 ? `（已本地保存 ${imgCount} 张图片）` : ''}`,
        articleId: saved.id,
      });
      setUrlInput('');
      setCustomTitle('');
    } catch (err) {
      setExtractNotice({
        type: 'error',
        text: err.response?.data?.detail || '抓取或保存失败，请检查链接是否可访问。',
      });
    } finally {
      setExtracting(false);
    }
  };

  const handleChatSubmit = (e) => {
    e.preventDefault();
    if (!chatInput.trim() || isStreaming) return;
    const text = chatInput;
    setChatInput('');
    sendAgentMessage(text);
  };

  if (!token) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '3rem 1.5rem' }}>
        <h2>网页转笔记（爬虫 Agent 服务）</h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem' }}>
          请先登录账号，以便将抓取整理的笔记直接保存到你的博客文章库中。
        </p>
        <Link to="/login" className="btn" style={{ display: 'inline-block', padding: '0.6rem 1.5rem' }}>
          去登录
        </Link>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="card" style={{ padding: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
          <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Globe size={22} /> 网页转笔记（爬虫 Agent）
          </h2>
          {status && (
            <span
              style={{
                fontSize: '0.85rem',
                padding: '0.3rem 0.75rem',
                borderRadius: '999px',
                background: status.llm_configured ? 'var(--success-bg)' : 'var(--warning-bg)',
                color: status.llm_configured ? 'var(--success-text)' : 'var(--warning-text)',
              }}
            >
              {status.llm_configured
                ? `Agent 就绪 (${status.model})`
                : '未配置 LLM Key（可直接抓取保存原文）'}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <input
            type="url"
            aria-label="网页链接"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="粘贴要抓取的网页链接，例如 https://example.com/article..."
            style={{ margin: 0 }}
          />
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="text"
              aria-label="自定义笔记标题"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="自定义笔记标题（可选，留空自动提取）"
              style={{ margin: 0, flex: '1 1 220px' }}
            />
            <button
              type="button"
              onClick={handleQuickAiSave}
              disabled={!urlInput.trim() || isStreaming}
              style={{ width: 'auto', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <Sparkles size={15} /> AI 提炼并存为笔记
            </button>
            <button
              type="button"
              onClick={handleDirectExtractSave}
              disabled={!urlInput.trim() || extracting}
              style={{
                width: 'auto',
                margin: 0,
                background: 'var(--bg-card)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <Save size={15} /> {extracting ? '抓取中...' : '直接抓取保存原文'}
            </button>
          </div>
        </div>

        {extractNotice && (
          <div role={extractNotice.type === 'error' ? 'alert' : 'status'}
            style={{
              marginTop: '1rem',
              padding: '0.75rem 1rem',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              background: extractNotice.type === 'success' ? 'var(--success-bg)' : 'var(--danger-bg)',
              color: extractNotice.type === 'success' ? 'var(--success-text)' : 'var(--danger-text)',
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              {extractNotice.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              {extractNotice.text}
            </span>
            {extractNotice.articleId && (
              <Link to={`/article/${extractNotice.articleId}`} style={{ fontWeight: 600, color: 'var(--primary)' }}>
                查看笔记 →
              </Link>
            )}
          </div>
        )}
      </div>

      <div className="card chat-shell note-chat-shell">
        <div className="chat-scroll" onScroll={onChatScroll} role="log" aria-label="笔记对话">
          {messages.length === 0 ? (
            <PageState title="开始整理网页" description="在上方输入链接，或直接发送整理要求。"/>
          ) : (
            messages.map((msg, idx) => (
              <div
                key={idx}
                style={{
                  alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
                  maxWidth: '94%', overflowWrap: 'anywhere',
                  padding: '0.85rem 1.1rem',
                  borderRadius: '12px',
                  background:
                    msg.role === 'user'
                      ? 'var(--action-bg)'
                      : msg.role === 'error'
                      ? 'var(--danger-bg)'
                      : 'var(--bg-card)',
                  color: msg.role === 'user' ? 'var(--on-action)' : msg.role === 'error' ? 'var(--danger-text)' : 'var(--text-primary)',
                  border: msg.role === 'user' ? 'none' : '1px solid var(--border)',
                }}
              >
                {msg.role === 'user' ? (
                  <div style={{ whiteSpace: 'pre-wrap' }}>{msg.content}</div>
                ) : (
                  <div className="markdown-content" style={{ margin: 0 }}>
                    <Markdown remarkPlugins={[remarkGfm]}>{msg.content || (isStreaming && idx === messages.length - 1 ? '思考中...' : '')}</Markdown>
                  </div>
                )}

                {msg.savedArticles && msg.savedArticles.length > 0 && (
                  <div style={{ marginTop: '0.75rem', paddingTop: '0.6rem', borderTop: '1px solid var(--border)', display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                    {msg.savedArticles.map((art) => (
                      <Link
                        key={art.id}
                        to={`/article/${art.id}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          padding: '0.3rem 0.7rem',
                          borderRadius: '6px',
                          background: 'var(--success-bg)',
                          color: 'var(--success-text)',
                          textDecoration: 'none',
                          fontSize: '0.85rem',
                          fontWeight: 600,
                        }}
                      >
                        <CheckCircle2 size={14} /> 已保存：{art.title} →
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}

          {activeTool && (
            <div style={{ alignSelf: 'flex-start', fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Wrench size={14} /> 正在调用工具：{activeTool}...
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>
        {showLatest && <button type="button" className="chat-latest secondary-button" onClick={jumpLatest}>回到最新消息 ↓</button>}

        <form onSubmit={handleChatSubmit} className="chat-composer">
          <input
            type="text"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            aria-label="笔记整理要求"
            placeholder="输入网页链接或整理要求..."
            disabled={isStreaming}
            style={{ margin: 0, flex: 1 }}
          />
          <button type="submit" disabled={isStreaming || !chatInput.trim()} style={{ width: 'auto', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Send size={15} /> 发送
          </button>
        </form>
      </div>
    </div>
  );
}

export default CrawlerNote;
