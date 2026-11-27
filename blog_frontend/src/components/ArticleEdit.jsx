import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getArticleDetail, editArticle } from '../api';
import ArticleEditor from './ArticleEditor';

function ArticleEdit() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [article, setArticle] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getArticleDetail(id)
      .then((response) => {
        setArticle(response.data.article);
        setLoading(false);
      })
      .catch((err) => {
        console.error('Error fetching article detail:', err);
        setError('获取文章详情失败');
        setLoading(false);
      });
  }, [id]);

  const handleUpdate = async ({ title, content, cover }) => {
    await editArticle(id, { title, content, cover });
    navigate(`/article/${id}`);
  };

  if (loading) {
    return <div className="card" style={{ textAlign: 'center', padding: '3rem' }}>加载中...</div>;
  }
  if (error || !article) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '3rem' }}>
        <p style={{ color: '#b02a37', marginBottom: '1rem' }}>{error || '文章不存在'}</p>
        <button onClick={() => navigate('/blog')} style={{ width: 'auto' }}>返回文章列表</button>
      </div>
    );
  }

  return (
    <ArticleEditor
      mode="edit"
      initialTitle={article.title || ''}
      initialContent={article.content || ''}
      initialCover={article.cover || ''}
      submitLabel="保存修改"
      onSubmit={handleUpdate}
    />
  );
}

export default ArticleEdit;
