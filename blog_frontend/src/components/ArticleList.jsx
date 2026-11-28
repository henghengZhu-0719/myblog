import React, { useEffect, useState, useRef, useCallback } from 'react';
import { getArticles } from '../api';
import { Link } from 'react-router-dom';
import { PenLine, Eye, FileText, Loader2, Calendar } from 'lucide-react';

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

function ArticleList() {
  const [articles, setArticles] = useState([]);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState('');
  const username = localStorage.getItem('username');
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
    setArticles([]);
    setPage(0);
    setHasMore(true);
    if (username) loadArticles(1);
    else setLoading(false);
    return () => { generation.current += 1; };
  }, [username, loadArticles]);

  useEffect(() => {
    if (!hasMore || loading || error || !username || !sentinelRef.current || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) loadArticles(page + 1);
    }, { rootMargin: '160px' });
    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [hasMore, loading, error, username, page, loadArticles]);

  if (!username) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '4rem 2rem' }}>
        <PenLine size={48} style={{ color: 'var(--primary)', marginBottom: '1rem' }} />
        <h2 style={{
          background: 'var(--primary-gradient)',
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
          marginBottom: '1rem'
        }}>
          开始您的创作之旅
        </h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>登录后即可查看和发布您的文章</p>
        <Link to="/login" className="btn">立即登录</Link>
      </div>
    );
  }

  return (
    <div>
      {articles.length === 0 && !loading && !error ? (
        <div className="card" style={{ textAlign: 'center', padding: '4rem 2rem' }}>
          <FileText size={56} style={{ color: 'var(--text-secondary)', marginBottom: '1rem', opacity: 0.5 }} />
          <h3 style={{ color: 'var(--text-primary)', marginBottom: '1rem' }}>还没有文章</h3>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>开始创作您的第一篇文章吧！</p>
          <Link to="/publish" className="btn" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <PenLine size={16} /> 写文章
          </Link>
        </div>
      ) : (
        <div className="article-grid">
          {articles.map((article, index) => {
            const excerpt = getPlainExcerpt(article.content, article.title);
            const dateStr = article.created_at
              ? new Date(article.created_at).toLocaleDateString('zh-CN')
              : '';
            return (
              <Link
                key={article.id}
                to={`/article/${article.id}`}
                className="article-card"
                style={{ animation: `fadeInUp 0.5s ease ${(index % 10) * 0.05}s both`, textDecoration: 'none' }}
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

      {error && <div className="empty-state" role="alert"><p>{error}</p><button onClick={() => loadArticles(page + 1)}>重新加载</button></div>}
      {!error && !loading && hasMore && <div className="load-more"><button className="secondary-button" onClick={() => loadArticles(page + 1)}>加载更多</button></div>}
      {/* 哨兵元素 + 加载状态 */}
      <div ref={sentinelRef} style={{ height: '1px' }} />
      {loading && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>
          <Loader2 size={24} style={{ animation: 'spin 1s linear infinite' }} />
        </div>
      )}
      {!hasMore && articles.length > 0 && (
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
          transform: translateY(-4px);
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
          transform: scale(1.05);
        }
        .article-card-cover-placeholder {
          display: flex;
          align-items: center;
          justify-content: center;
          background: linear-gradient(135deg, rgba(102, 126, 234, 0.12) 0%, rgba(254, 44, 85, 0.1) 100%);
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
