import React, { useEffect, useState } from 'react';
import { Button, Notice, PageState } from './ui';
import { useParams, useNavigate } from 'react-router-dom';
import { getArticleDetail, editArticle } from '../api';
import ArticleEditor from './ArticleEditor';

function ArticleEdit() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [article, setArticle] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setArticle(null);
    getArticleDetail(id)
      .then((response) => {
        if (!active) return;
        setArticle(response.data.article);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        console.error('Error fetching article detail:', err);
        setError('获取文章详情失败');
        setLoading(false);
      });
    return () => { active = false; };
  }, [id, retry]);

  const handleUpdate = async ({ title, content, cover }) => {
    await editArticle(id, { title, content, cover });
    navigate(`/article/${id}`);
  };

  if (loading) return <PageState kind="loading" title="正在加载编辑器…"/>;
  if (error || !article) return <PageState kind="error" title={error || '文章不存在'}><Button onClick={() => setRetry(v => v + 1)}>重试</Button><Button variant="secondary" onClick={() => navigate('/blog')}>返回博客</Button></PageState>;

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
