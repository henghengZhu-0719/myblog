import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
});

export const getAccess = (signal) => api.get('/access', { signal });
export const getMyArticles = (page = 1, size = 10) =>
  api.get('/articles', { params: { page, size } });
export const getArticles = (username, page = 1, size = 10) =>
  api.get(`/users/${username}/articles`, { params: { page, size } });
export const getArticleDetail = (id) => api.get(`/articles/${id}`);
export const publishArticle = (data) => api.post('/articles', data);
export const searchUsers = (searchname, page = 1, size = 10) => api.get('/users', { params: { searchname, page, size } });
export const getUserById = (id) => api.get(`/users/${id}`);
export const deleteArticle = (id) => api.delete(`/articles/${id}`);
export const editArticle = (id, data) => api.put(`/articles/${id}`, data);
export const uploadEditorImage = (file) => {
  const formData = new FormData();
  formData.append('file', file);
  return api.post('/media/image', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};
export const getCrawlerNoteStatus = () => api.get('/crawler-note/status');
export const extractWebpageNote = (data) => api.post('/crawler-note/extract', data);

// AI Chat is handled using fetch for SSE in the component directly, so we can remove sendChatMessage from here.

export default api;
