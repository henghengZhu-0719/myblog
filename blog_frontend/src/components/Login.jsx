import React, { useState } from 'react';
import { Button, Notice } from './ui';
import { login } from '../api';
import { useNavigate, Link } from 'react-router-dom';

function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');

    try {
      const { data } = await login(username, password);
      localStorage.setItem('token', data.access_token);
      localStorage.setItem('username', username);
      navigate('/');
    } catch (err) {
      setError('用户名或密码错误');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <section className="auth-panel">
        <div className="auth-heading"><h1>欢迎回来</h1><p>登录到你的个人博客</p></div>
        {error && <Notice>{error}</Notice>}
        <form onSubmit={handleSubmit} className="ui-form">
          <label className="ui-field" htmlFor="auth-username">用户名<input id="auth-username" name="username" autoComplete="username" autoCapitalize="none" value={username} onChange={e => setUsername(e.target.value)} required disabled={isLoading} placeholder="输入用户名"/></label>
          <label className="ui-field" htmlFor="auth-password">密码<input id="auth-password" name="password" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required disabled={isLoading} placeholder="输入密码"/></label>
          
          <Button type="submit" busy={isLoading} className="ui-full">登录</Button>
        </form>
        <p className="auth-footer">还没有账号？ <Link to="/register">立即注册</Link></p>
      </section>
    </div>
  );
}

export default Login;
