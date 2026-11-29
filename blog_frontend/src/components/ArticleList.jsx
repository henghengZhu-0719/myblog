import React, { useEffect, useState, useRef, useCallback, useLayoutEffect } from 'react';
import { Button, PageState } from './ui';
import { getArticles } from '../api';
import { Link, useNavigationType, useLocation } from 'react-router-dom';
import { PenLine, Eye, Calendar, Search, LayoutGrid, List, X } from 'lucide-react';

const DEFAULT_COVER_URL = '/api/uploads/default-cover.jpg';

function getPlainExcerpt(content = '', title = '') {
  if (!content) return '';
  let text = content
    // 移除开头的“原文链接”引用行
    .replace(/^\s*>\s*原文链接[:：].*$/gm, '')
    // 移除 Markdown 图片与 HTML 图片
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/<img[^>]*>/gi, '')
    // 链接转为纯文本
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    // 移除代码块和行内代码标记
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    // 移除标题、引用、加粗、斜体、列表符号与裸 URL
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/[*_~]+/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // 如果正文开头与标题重复，去掉重复标题
  const cleanTitle = (title || '').trim();
  if (cleanTitle && text.startsWith(cleanTitle)) {
    text = text.slice(cleanTitle.length).trim();
  }
  return text.slice(0, 120);
}

// Memory-only snapshot; never persist private article bodies to browser storage.
let listSnapshot = null;
export function clearBlogSnapshot() { listSnapshot = null; }
function ArticleList() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const username = localStorage.getItem('token') ? localStorage.getItem('username') : null;
  const restore = useRef(Boolean(listSnapshot && listSnapshot.username === username && (navigationType === 'POP' || location.state?.restoreBlog)));
  const initial = restore.current ? listSnapshot : null;
  const [query, setQuery] = useState(initial?.query || '');
  const [layout, setLayout] = useState(() => localStorage.getItem('myblog-article-layout') || 'auto');
  const [searchAll, setSearchAll] = useState(false);
  const [searchProgress, setSearchProgress] = useState('');
  const snapshot = useRef(null);
  const restoreY = useRef(initial?.y || 0);
  const [articles, setArticles] = useState(initial?.articles || []);
  const [page, setPage] = useState(initial?.page || 0);
  const [loading, setLoading] = useState(!initial);
  const [hasMore, setHasMore] = useState(initial?.hasMore ?? true);
  const [error, setError] = useState('');
  const sentinelRef = useRef(null);
  const busy = useRef(false);
  const generation = useRef(0);

  const loadArticles = useCallback(async (pageNum) => {
    if (!username || busy.current) return;
    const current = generation.current;
    busy.current = true;
    setLoading(true);
    setError('');
    try {
      const { data } = await getArticles(username, pageNum, 10);
      if (current !== generation.current) return;
      const rows = data.articles || [];
      setArticles(prev => pageNum === 1 ? rows : [...prev, ...rows.filter(row => !prev.some(existing => existing.id === row.id))]);
      setPage(pageNum);
      setHasMore(pageNum < (data.total_page || 1));
    } catch {
      if (current === generation.current) setError('文章加载失败，请重试。');
    } finally {
      if (current === generation.current) { busy.current = false; setLoading(false); }
    }
  }, [username]);

  useEffect(() => {
    generation.current += 1;
    busy.current = false;
    if (restore.current) { restore.current = false; return () => { generation.current += 1; }; }
    setArticles([]);
    setPage(0);
    setHasMore(true);
    if (username) loadArticles(1);
    else setLoading(false);
    return () => { generation.current += 1; };
  }, [username, loadArticles]);

  useEffect(() => {
    localStorage.setItem('myblog-article-layout', layout);
  }, [layout]);
  useLayoutEffect(() => {
    snapshot.current = { username, articles, page, hasMore, query };
  }, [username, articles, page, hasMore, query]);
  useLayoutEffect(() => {
    window.scrollTo(0, restoreY.current);
    const save = () => { if (snapshot.current) listSnapshot = { ...snapshot.current, y: window.scrollY }; };
    window.addEventListener('scroll', save, { passive: true });
    return () => { window.removeEventListener('scroll', save); };
  }, []);
  const saveSnapshot = () => { if (snapshot.current) listSnapshot = { ...snapshot.current, y: window.scrollY }; };
  useEffect(() => {
    if (!searchAll) return;
    if (error || !hasMore) { setSearchAll(false); setSearchProgress(''); return; }
    if (!loading) {
      setSearchProgress('正在搜索更多文章…');
      loadArticles(page + 1);
    }
  }, [searchAll, error, hasMore, loading, page, loadArticles]);
  const normalized = query.trim().toLocaleLowerCase();
  const visibleArticles = normalized ? articles.filter(a => ((a.title || '') + ' ' + (a.content || '')).toLocaleLowerCase().includes(normalized)) : articles;

  useEffect(() => {
    if (normalized || !hasMore || loading || error || !username || !sentinelRef.current || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) loadArticles(page + 1);
    }, { rootMargin: '160px' });
    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [hasMore, loading, error, username, page, loadArticles, normalized]);

  if (!username) {
    return <PageState title="登录后开始创作" description="查看和管理你的个人文章与笔记。"><Link to="/login" className="btn">立即登录</Link></PageState>;
  }

  return (
    <div className="blog-library">
      <header className="library-heading"><div><h1>我的博客</h1><p>记录、整理和回顾你的知识。</p></div><Link className="btn library-create" to="/publish"><PenLine size={17}/> 新建</Link><div className="library-layout-compact"><LayoutGrid size={18} aria-hidden="true"/><select aria-label="文章显示方式" value={layout} onChange={e => setLayout(e.target.value)}><option value="auto">自动</option><option value="list">列表</option><option value="grid">卡片</option></select></div></header>
      <div className="library-toolbar">
        <div className="library-search"><Search size={19} aria-hidden="true"/><input type="search" aria-label="搜索文章标题与正文" value={query} onChange={e => { setQuery(e.target.value); setSearchAll(false); setSearchProgress(''); }} placeholder="搜索文章标题与正文…"/>{query && <button type="button" className="ui-icon-button" aria-label="清空搜索" onClick={() => { setQuery(''); setSearchAll(false); setSearchProgress(''); }}><X size={17}/></button>}</div>
        <div className="library-layout" role="group" aria-label="文章显示方式">{[{id:'auto',label:'自动'},{id:'list',label:'列表',Icon:List},{id:'grid',label:'卡片',Icon:LayoutGrid}].map(({id,label,Icon}) => <button key={id} className={layout === id ? 'active' : ''} aria-pressed={layout === id} title={label} onClick={() => setLayout(id)}>{Icon && <Icon size={17}/>}<span>{label}</span></button>)}</div>
      </div>
      {normalized && <div className="library-search-status" role="status">已加载 {articles.length} 篇，匹配 {visibleArticles.length} 篇。{hasMore && '还有未搜索的文章。'} {hasMore && !searchAll && <button className="secondary-button" disabled={loading} onClick={() => setSearchAll(true)}>搜索剩余文章</button>}{searchAll && <button className="secondary-button" onClick={() => { setSearchAll(false); setSearchProgress(''); }}>停止搜索</button>} {searchProgress}</div>}
      {normalized && visibleArticles.length === 0 && !loading && !error && <PageState title={hasMore ? '已加载文章中没有匹配项' : '未找到匹配文章'} description={hasMore ? '可继续搜索剩余文章。' : '试试其他关键词。'}/>}
      {articles.length === 0 && !loading && !error && !normalized ? (
        <PageState title="还没有文章" description="开始创作你的第一篇文章吧。"><Link to="/publish" className="btn"><PenLine size={16}/> 写文章</Link></PageState>
      ) : (
        <div className={`article-grid library-layout-${layout}`}>
          {visibleArticles.map((article) => {
            const excerpt = getPlainExcerpt(article.content, article.title);
            const dateStr = article.created_at
              ? new Date(article.created_at).toLocaleDateString('zh-CN')
              : '';
            return (
              <Link
                key={article.id}
                to={`/article/${article.id}`}
                className="article-card"
                onClick={saveSnapshot}
                style={{ textDecoration: 'none' }}
              >
                <div className="article-card-cover">
                  <img
                    src={article.cover || DEFAULT_COVER_URL}
                    alt={article.title}
                    loading="lazy"
                    onError={(e) => {
                      if (!e.currentTarget.src.endsWith(DEFAULT_COVER_URL)) {
                        e.currentTarget.src = DEFAULT_COVER_URL;
                      }
                    }}
                  />
                </div>
                <div className="article-card-body">
                  <h3 className="article-card-title">{article.title}</h3>
                  {excerpt && (
                    <p className="article-card-excerpt">{excerpt}</p>
                  )}
                  <div className="article-card-meta">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                      <Eye size={14} />
                      {article.view_count || 0} 次阅读
                    </span>
                    {dateStr && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                        <Calendar size={13} />
                        {dateStr}
                      </span>
                    )}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {error && <PageState kind="error" title={error}><Button onClick={() => loadArticles(page + 1)}>重新加载</Button></PageState>}
      {!normalized && !error && !loading && hasMore && <div className="load-more"><button className="secondary-button" onClick={() => loadArticles(page + 1)}>加载更多</button></div>}
      {/* 哨兵元素 + 加载状态 */}
      <div ref={sentinelRef} style={{ height: '1px' }} />
      {loading && <PageState kind="loading" title="正在加载文章…"/>}
      {!normalized && !hasMore && articles.length > 0 && (
        <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          — 已经到底了 —
        </div>
      )}

      <style>{`
        .article-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
          gap: 1.5rem;
        }
        .article-card {
          background: var(--bg-main);
          border: 1px solid var(--border);
          border-radius: 14px;
          overflow: hidden;
          transition: var(--transition);
          box-shadow: var(--shadow);
          cursor: pointer;
          display: flex;
          flex-direction: column;
          height: 100%;
        }
        .article-card:hover {
          transform: none;
          box-shadow: var(--shadow-hover);
          border-color: var(--primary);
        }
        .article-card-cover {
          width: 100%;
          aspect-ratio: 16 / 9;
          overflow: hidden;
          background: var(--bg-card);
          flex-shrink: 0;
        }
        .article-card-cover img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
          transition: transform 0.35s ease;
        }
        .article-card:hover .article-card-cover img {
          transform: none;
        }
        .article-card-cover-placeholder {
          display: flex;
          align-items: center;
          justify-content: center;
          background: var(--bg-card);
          color: var(--text-secondary);
        }
        .article-card-body {
          padding: 1.15rem 1.25rem 1rem;
          display: flex;
          flex-direction: column;
          flex: 1;
        }
        .article-card-title {
          margin: 0 0 0.55rem;
          color: var(--text-primary);
          font-weight: 600;
          font-size: 1.05rem;
          line-height: 1.45;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        .article-card-excerpt {
          margin: 0 0 1rem;
          color: var(--text-secondary);
          font-size: 0.875rem;
          line-height: 1.6;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        .article-card-meta {
          margin-top: auto;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          color: var(--text-secondary);
          font-size: 0.875rem;
          padding-top: 0.7rem;
          border-top: 1px solid var(--border);
        }
        @keyframes fadeInUp {
          from { opacity: 0; transform: translateY(30px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        /* 平板端：小屏三列 */
        @media (max-width: 1024px) {
          .article-grid {
            grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr));
            gap: 1rem;
          }
        }
        /* 手机端：单列阅读列表 */
        @media (max-width: 768px) {
          .article-grid {
            grid-template-columns: minmax(0, 1fr);
            gap: 0.75rem;
          }
          .article-card {
            border-radius: 12px;
            flex-direction: row-reverse;
            align-items: center;
            padding: 12px;
            gap: 12px;
          }
          .article-card-cover { width: 92px; aspect-ratio: 1; border-radius: 8px; }
          .article-card-body {
            padding: 0;
            min-width: 0;
          }
          .article-card-title {
            font-size: 1rem;
            margin-bottom: 0.4rem;
          }
          .article-card-excerpt {
            font-size: 0.8rem;
            margin-bottom: 0.65rem;
          }
        }
      `}</style>
    </div>
  );
}

export default ArticleList;
