import React, { useState, useEffect } from 'react';
import { Button, Notice, PageState } from './ui';
import { useParams, Link } from 'react-router-dom';
import { getUserById, getArticles } from '../api';

function UserHome() {
  const { id } = useParams();
  const [user, setUser] = useState(null);
  const [articles, setArticles] = useState([]);
  const [articlePage, setArticlePage] = useState(1);
  const [articleTotalPage, setArticleTotalPage] = useState(1);
  const [articleTotal, setArticleTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [articleError, setArticleError] = useState('');
  const [articlesLoading, setArticlesLoading] = useState(false);

  const fetchUserArticles = async (username, page) => {
    setArticlesLoading(true);
    setArticleError('');
    try {
      const articlesResponse = await getArticles(username, page, 10);
      const data = articlesResponse.data;
      setArticles(data.articles || []);
      setArticleTotal(data.total || 0);
      setArticleTotalPage(data.total_page || 1);
      setArticlePage(page);
    } catch (err) {
      setArticleError('文章加载失败，请重试。');
    } finally { setArticlesLoading(false); }
  };

  useEffect(() => {
    const fetchUserData = async () => {
      setLoading(true);
      setError('');
      try {
        const userResponse = await getUserById(id);
        const userData = userResponse.data;
        setUser(userData);
        
        // Fetch articles using username
        if (userData && userData.username) {
          await fetchUserArticles(userData.username, 1);
        }
      } catch (err) {
        if (err.response && err.response.status === 404) {
          setError('用户不存在');
        } else {
          setError('获取用户信息失败');
        }
      } finally {
        setLoading(false);
      }
    };

    if (id) {
      fetchUserData();
    }
  }, [id, retry]);

  if (loading) return <PageState kind="loading" title="正在加载用户主页…"/>;
  if (error) return <PageState kind="error" title={error}><Button onClick={() => setRetry(v => v + 1)}>重试</Button></PageState>;
  if (!user) return <PageState title="未找到用户"/>;

  return (
    <div>
      <div className="card">
        <div style={{display: 'flex', alignItems: 'center', gap: '20px', marginBottom: '20px'}}>
          {user.avatar ? (
            <img 
              src={user.avatar} 
              alt={user.username} 
              style={{width: '80px', height: '80px', borderRadius: '50%', objectFit: 'cover'}} 
            />
          ) : (
            <div style={{width: '80px', height: '80px', borderRadius: '50%', background: 'var(--bg-hover)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '24px', color: 'var(--text-primary)'}}>
              {user.username && user.username[0] ? user.username[0].toUpperCase() : '?'}
            </div>
          )}
          <div>
            <h3>{user.username}</h3>
            <p>加入时间: {new Date(user.create_time).toLocaleDateString()}</p>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <h4 style={{ margin: 0 }}>发布的文章（共 {articleTotal} 篇）</h4>
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                onClick={() => fetchUserArticles(user.username, Math.max(1, articlePage - 1))}
                disabled={articlesLoading || articlePage <= 1}
                style={{ width: 'auto', marginBottom: 0, padding: '6px 10px' }}
              >
                上一页
              </button>
              <button
                onClick={() => fetchUserArticles(user.username, Math.min(articleTotalPage, articlePage + 1))}
                disabled={articlesLoading || articlePage >= articleTotalPage}
                style={{ width: 'auto', marginBottom: 0, padding: '6px 10px' }}
              >
                下一页
              </button>
            </div>
            <small>
              第 {articlePage} / {articleTotalPage} 页
            </small>
          </div>
        </div>

        {articleError && <Notice>{articleError} <Button variant="secondary" onClick={() => fetchUserArticles(user.username, articlePage)}>重试</Button></Notice>}
        {articlesLoading ? <PageState kind="loading" title="正在加载文章…"/> : articleError ? null : articles.length === 0 ? (
          <PageState title="该用户暂无文章"/>
        ) : (
          <div className="article-grid">
            {articles.map(article => (
              <div key={article.id} className="article-card">
                <h3>
                  <Link to={`/article/${article.id}`}>{article.title}</Link>
                </h3>
                <div className="article-card-content">
                  {/* 用户主页这里没有内容摘要，可以加上简单的描述或者留空 */}
                  <p>{(article.content || '')
                    .replace(/^\s*>\s*原文链接[:：].*$/gm, '')
                    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
                    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
                    .replace(/^#{1,6}\s+/gm, '')
                    .replace(/[*_~`>]+/g, '')
                    .replace(/https?:\/\/\S+/g, '')
                    .replace(/\s+/g, ' ')
                    .trim()
                    .substring(0, 100)}</p>
                </div>
                <div className="article-card-footer">
                  <span>阅读量: {article.view_count || 0}</span>
                  <span>发布于: {new Date(article.created_at || article.create_time).toLocaleDateString()}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default UserHome;
