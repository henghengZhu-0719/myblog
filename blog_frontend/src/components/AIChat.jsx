import React, { useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Globe } from 'lucide-react';
import ChatInput from './ChatInput';
import { Button, Notice, PageState } from './ui';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

function AIChat() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [userId, setUserId] = useState(null);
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

  const scrollToBottom = () => {
    const scroller = messagesEndRef.current?.closest('.chat-scroll');
    if (scroller && followLatest.current) scroller.scrollTop = scroller.scrollHeight;
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // 获取当前登录用户的 user_id，用于与后端会话关联
  useEffect(() => {
    const username = localStorage.getItem('username');
    const token = localStorage.getItem('token');
    if (!username || !token) return;
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(`/api/users/by-username/${encodeURIComponent(username)}`, {
          headers: {
            'Authorization': `Bearer ${token}`
          },
          signal: controller.signal
        });
        if (res.ok) {
          const data = await res.json();
          if (data.user_id) {
            setUserId(data.user_id);
          }
        }
      } catch (_) {
        // 忽略获取失败，后续请求仍可不带 user_id
      }
    })();
    return () => controller.abort();
  }, []);

  const handleSend = async (e) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;

    const userMessage = input.trim();
    setInput('');
    setMessages(prev => [...prev, { role: 'user', content: userMessage }]);
    followLatest.current = true;
    setShowLatest(false);
    setIsLoading(true);

    setMessages(prev => [...prev, { role: 'ai', content: '', events: [] }]);

    try {
      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({ message: userMessage, user_id: userId })
      });

      if (!response.ok) {
        throw new Error('Network response was not ok');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let aiText = '';
      let buffer = '';

      const updateEvents = () => {
        setMessages(prev => {
          const newMsgs = [...prev];
          const last = newMsgs[newMsgs.length - 1];
          last.content = aiText;
          return newMsgs;
        });
      };

      const updateTextLoop = async () => {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });

          const parts = buffer.split('\n\n');
          buffer = parts.pop() || '';

          for (const part of parts) {
            const line = part.trim();
            if (line.startsWith('data: ')) {
              const dataStr = line.slice(6).trim();
              if (dataStr === '[DONE]') {
                continue;
              }
              try {
                const data = JSON.parse(dataStr);
                if (data.type === 'text' && data.content) {
                  aiText += data.content;
                  updateEvents();
                } else if (data.type === 'tool_start') {
                  setMessages(prev => {
                    const newMsgs = [...prev];
                    const last = { ...newMsgs[newMsgs.length - 1] };
                    last.events = [...(last.events || []), { type: 'tool_start', tool: data.tool }];
                    newMsgs[newMsgs.length - 1] = last;
                    return newMsgs;
                  });
                } else if (data.type === 'tool_end') {
                  setMessages(prev => {
                    const newMsgs = [...prev];
                    const last = { ...newMsgs[newMsgs.length - 1] };
                    last.events = [...(last.events || []), { type: 'tool_end', tool: data.tool }];
                    newMsgs[newMsgs.length - 1] = last;
                    return newMsgs;
                  });
                }
              } catch (err) {
                console.error('Failed to parse SSE data:', err, dataStr);
              }
            }
          }
        }
      };

      await updateTextLoop();
    } catch (error) {
      console.error('Chat error:', error);
      setMessages(prev => {
        const newMsgs = [...prev];
        newMsgs.pop();
        return [...newMsgs, { role: 'error', content: '请求失败，请稍后重试。' }];
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="card chat-shell">
      <div className="chat-heading research-heading"><h2 style={{ margin: 0, fontSize: "inherit" }}>深度研究</h2><Link className="research-note-link" to="/crawler-note"><Globe size={17} aria-hidden="true"/>网页笔记</Link></div>
      
      <div className="chat-scroll" onScroll={onChatScroll} role="log" aria-label="对话消息">
        {messages.length === 0 ? (
          <PageState title="开始一次研究" description="输入问题，让 AI 帮你查找和整理信息。"/>
        ) : (
          messages.map((msg, idx) => (
            <div key={idx}>
              {msg.role === 'user' ? (
                <div style={{
                  alignSelf: 'flex-end',
                  maxWidth: '94%', overflowWrap: 'anywhere',
                  backgroundColor: 'var(--action-bg)',
                  color: 'var(--on-action)',
                  padding: '10px 15px',
                  borderRadius: '8px',
                  boxShadow: 'none',
                  whiteSpace: 'pre-wrap',
                  marginLeft: 'auto',
                  marginBottom: '8px'
                }}>
                  {msg.content}
                </div>
              ) : msg.role === 'error' ? (
                <div style={{
                  alignSelf: 'flex-start',
                  maxWidth: '94%', overflowWrap: 'anywhere',
                  backgroundColor: 'var(--danger-bg)',
                  color: 'var(--danger-text)',
                  padding: '10px 15px',
                  borderRadius: '8px',
                  marginBottom: '8px'
                }}>
                  {msg.content}
                </div>
              ) : (
                <div style={{ alignSelf: 'flex-start', maxWidth: '94%', overflowWrap: 'anywhere', marginBottom: '8px' }}>
                  {msg.events && msg.events.map((evt, ei) => (
                    <div key={ei} style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '6px 12px',
                      marginBottom: '4px',
                      borderRadius: '6px',
                      fontSize: '13px',
                      backgroundColor: evt.type === 'tool_start' ? 'var(--warning-bg)' : 'var(--success-bg)',
                      color: evt.type === 'tool_start' ? 'var(--warning-text)' : 'var(--success-text)',
                      border: '1px solid var(--border)'
                    }}>
                      <span>{evt.type === 'tool_start' ? '🔧' : '✅'}</span>
                      <span>{evt.type === 'tool_start' ? `正在执行: ${evt.tool}` : `完成: ${evt.tool}`}</span>
                    </div>
                  ))}
                  {msg.content && (
                    <div style={{
                      backgroundColor: 'var(--bg-card)',
                      color: 'var(--text-primary)',
                      padding: '10px 15px',
                      borderRadius: '8px',
                      boxShadow: 'none',
                      marginTop: msg.events && msg.events.length > 0 ? '8px' : 0
                    }}>
                      <div className="markdown-content" style={{ margin: 0 }}>
                        <Markdown remarkPlugins={[remarkGfm]}>{msg.content}</Markdown>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))
        )}
        {isLoading && (
          <div style={{ alignSelf: 'flex-start', backgroundColor: 'var(--bg-card)', padding: '10px 15px', borderRadius: '8px', color: 'var(--text-secondary)' }}>
            正在思考...
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>
        {showLatest && <button type="button" className="chat-latest secondary-button" onClick={jumpLatest}>回到最新消息 ↓</button>}

      <form onSubmit={handleSend} className="chat-composer">
        <ChatInput value={input} onChange={setInput} label="研究问题" placeholder="输入你的问题…" disabled={isLoading}/>
        <Button type="submit" busy={isLoading} disabled={!input.trim()}>
          发送
        </Button>
      </form>
    </div>
  );
}

export default AIChat;
