import React, { useState } from 'react';
import { Button, Notice } from './ui';
import { register } from '../api';
import { useNavigate, Link } from 'react-router-dom';

function Register() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [avatar, setAvatar] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');

    try {
      await register(username, password, avatar);
      navigate('/login');
    } catch (err) {
      setError('注册失败，用户名可能已存在。');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <section className="auth-panel">
        <div className="auth-heading"><h1>创建账号</h1><p>创建你的 MyBlog 账号</p></div>
        {error && <Notice>{error}</Notice>}
        <form onSubmit={handleSubmit} className="ui-form">
          <label className="ui-field" htmlFor="auth-username">用户名<input id="auth-username" name="username" autoComplete="username" autoCapitalize="none" value={username} onChange={e => setUsername(e.target.value)} required disabled={isLoading} placeholder="输入用户名"/></label>
          <label className="ui-field" htmlFor="auth-password">密码<input id="auth-password" name="password" type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} required disabled={isLoading} placeholder="输入密码"/></label>
          <label className="ui-field" htmlFor="auth-avatar">头像链接（可选）<input id="auth-avatar" name="avatar" value={avatar} onChange={e => setAvatar(e.target.value)} disabled={isLoading} placeholder="粘贴头像图片链接"/></label>
          <Button type="submit" busy={isLoading} className="ui-full">注册</Button>
        </form>
        <p className="auth-footer">已有账号？ <Link to="/login">立即登录</Link></p>
      </section>
    </div>
  );
}

export default Register;
