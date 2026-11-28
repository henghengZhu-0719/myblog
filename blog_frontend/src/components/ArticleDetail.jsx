import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { getArticleDetail, deleteArticle } from '../api';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import '../markdown.css';
import './ArticleDetail.css';

function ArticleDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [articleData, setArticleData] = useState(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const currentUser = localStorage.getItem('username');

  useEffect(() => {
    let active = true;
    setArticleData(null);
    setError('');
    getArticleDetail(id)
      .then(response => { if (active) setArticleData(response.data); })
      .catch(() => { if (active) setError('无法加载文章，请稍后重试。'); });
    return () => { active = false; };
  }, [id, retry]);

  const handleDelete = async () => {
    if (window.confirm('确定要删除这篇文章吗？')) {
      try {
        await deleteArticle(id);
        alert('删除成功');
        navigate('/');
      } catch (error) {
        console.error('Failed to delete article:', error);
        alert('删除失败');
      }
    }
  };

  if (error) return <div className="empty-state" role="alert"><p>{error}</p><button onClick={() => setRetry(v => v + 1)}>重新加载</button></div>;
  if (!articleData) return <div className="empty-state" role="status">正在加载文章…</div>;

  const { article, author } = articleData;

  return (
    <article className="article-detail-container">
      <Link to="/blog" className="article-back">← 返回博客</Link>
      <div className="card">
        <div className="article-header">
          <h1>{article.title}</h1>
          {currentUser === author && (
            <div className="article-actions">
              <Link to={`/edit/${article.id}`} className="article-back">编辑</Link>
              <button onClick={handleDelete} style={{background: '#dc3545', padding: '5px 10px', fontSize: '14px', width: 'auto'}}>删除</button>
            </div>
          )}
        </div>
        <p><small>作者: {author} | 阅读量: {article.view_count} | 时间: {new Date(article.create_time || article.created_at).toLocaleDateString()}</small></p>
        
        {article.cover && <img src={article.cover} alt="Cover" style={{maxWidth: '100%', marginBottom: '20px', borderRadius: '4px'}} />}
        
        <div className="markdown-content">
          <Markdown 
            remarkPlugins={[remarkGfm]}
          >
            {article.content}
          </Markdown>
        </div>
      </div>
    </article>
  );
}

export default ArticleDetail;
