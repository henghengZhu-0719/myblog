import React, { useEffect, useState } from 'react';
import { Button, PageState, ConfirmDialog } from './ui';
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
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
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
    if (deleting) return;
    setDeleting(true);
    setDeleteError('');
    try { await deleteArticle(id); navigate('/blog'); }
    catch { setDeleteError('删除失败，请重试。'); }
    finally { setDeleting(false); }
  };

  if (error) return <PageState kind="error" title={error}><Button onClick={() => setRetry(v => v + 1)}>重新加载</Button></PageState>;
  if (!articleData) return <PageState kind="loading" title="正在加载文章…"/>;

  const { article, author } = articleData;

  return (
    <article className="article-detail-container">
      <Link to="/blog" state={{ restoreBlog: true }} className="article-back">← 返回博客</Link>
      <div className="card">
        <div className="article-header">
          <h1>{article.title}</h1>
          {currentUser === author && (
            <div className="article-actions">
              <Link to={`/edit/${article.id}`} className="article-back">编辑</Link>
              <Button variant="danger" onClick={() => { setDeleteError(''); setDeleteOpen(true); }}>删除</Button>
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
      <ConfirmDialog open={deleteOpen} onClose={() => setDeleteOpen(false)} onConfirm={handleDelete} title="删除文章？" description="删除后无法恢复，请确认是否继续。" confirmLabel="删除文章" busy={deleting} error={deleteError}/>
    </article>
  );
}

export default ArticleDetail;
