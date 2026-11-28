import React, { useState } from 'react';
import { Button, Notice, PageState } from './ui';
import { searchUsers } from '../api';
import { Link } from 'react-router-dom';

function UserSearch() {
  const [searchname, setSearchname] = useState('');
  const [users, setUsers] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [searched, setSearched] = useState(false);

  const handleSearch = async (e, newPage = 1) => {
    if (e) e.preventDefault();
    if (!searchname.trim() || loading) return;

    setLoading(true);
    setError('');
    
    try {
      const response = await searchUsers(searchname, newPage);
      const data = response.data;
      setUsers(data.users || []);
      setPage(data.page);
      setHasMore(data.has_more);
      setSearched(true);
    } catch (err) {
      console.error('Search error:', err);
      setError('查询失败，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  const handlePageChange = (newPage) => {
    handleSearch(null, newPage);
  };

  return (
    <div>
      <div className="card">
        <h2>搜索用户</h2>
        <form onSubmit={(e) => handleSearch(e, 1)} style={{display: 'flex', gap: '10px'}}>
          <input
            type="text"
            placeholder="输入用户名关键字..."
            value={searchname}
            onChange={(e) => setSearchname(e.target.value)}
            aria-label="用户名关键词" style={{flex: 1, minWidth: 0, marginBottom: 0}}
          />
          <button type="submit" disabled={loading} style={{width: 'auto'}}>
            {loading ? '搜索中...' : '搜索'}
          </button>
        </form>
        {error && <Notice>{error}</Notice>}
      </div>

      {loading && <PageState kind="loading" title="正在搜索用户…"/>}
      {searched && !loading && !error && (
        <div className="card">
          <h3>搜索结果</h3>
          {users.length === 0 ? (
            <PageState title="未找到匹配的用户" description="试试其他关键词。"/>
          ) : (
            <div>
              {users.map(user => (
                <div key={user.id} style={{
                  display: 'flex', 
                  justifyContent: 'space-between', 
                  alignItems: 'center', 
                  padding: '15px 0', 
                  borderBottom: '1px solid var(--border)'
                }}>
                  <div style={{display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0, overflowWrap: 'anywhere'}}>
                    <div style={{
                      width: '50px', 
                      height: '50px', 
                      borderRadius: '50%', 
                      background: 'var(--bg-hover)', 
                      display: 'flex', 
                      alignItems: 'center', 
                      justifyContent: 'center',
                      color: 'var(--text-primary)',
                      fontWeight: 'bold'
                    }}>
                      {user.username[0].toUpperCase()}
                    </div>
                    <div>
                      <h4 style={{margin: '0 0 5px 0'}}>
                        <Link to={`/user/${user.id}`} style={{textDecoration: 'none', color: 'var(--text-primary)'}}>
                          {user.username}
                        </Link>
                      </h4>
                      <small style={{color: 'var(--text-secondary)'}}>
                        加入时间: {new Date(user.create_time).toLocaleDateString()}
                      </small>
                    </div>
                  </div>
                  <Link to={`/user/${user.id}`} className="btn" style={{
                    padding: '5px 15px', 
                    fontSize: '14px', 
                    textDecoration: 'none',
                    backgroundColor: 'var(--action-bg)',
                    color: 'white',
                    borderRadius: '4px'
                  }}>
                    查看主页
                  </Link>
                </div>
              ))}
            </div>
          )}

          {users.length > 0 && (
            <div style={{display: 'flex', justifyContent: 'center', gap: '10px', flexWrap: 'wrap', marginTop: '20px'}}>
              <button 
                onClick={() => handlePageChange(page - 1)} 
                disabled={page <= 1 || loading}
                style={{width: 'auto'}}
              >
                上一页
              </button>
              <span style={{lineHeight: '38px'}}>第 {page} 页</span>
              <button 
                onClick={() => handlePageChange(page + 1)} 
                disabled={!hasMore || loading}
                style={{width: 'auto'}}
              >
                下一页
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default UserSearch;
