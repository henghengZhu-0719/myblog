import React from 'react';
import { useNavigate } from 'react-router-dom';
import { publishArticle } from '../api';
import ArticleEditor from './ArticleEditor';

function Publish() {
  const navigate = useNavigate();

  const handlePublish = async ({ title, content, cover }) => {
    const res = await publishArticle({ title, content, cover });
    const createdId = res.data?.id;
    navigate(createdId ? `/article/${createdId}` : '/blog');
  };

  return (
    <ArticleEditor
      mode="create"
      draftKey="myblog_publish_draft_v1"
      submitLabel="发布文章"
      onSubmit={handlePublish}
    />
  );
}

export default Publish;
