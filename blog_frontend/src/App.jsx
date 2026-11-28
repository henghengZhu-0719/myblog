import React from 'react';
import { BrowserRouter as Router, Routes, Route, Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { BookOpen, Bot, PenLine, FileText, Globe, Menu, X, Search, LogOut, LogIn, UserPlus } from 'lucide-react';
import Login from './components/Login';
import Register from './components/Register';
import ArticleList from './components/ArticleList';
import Publish from './components/Publish';
import ArticleDetail from './components/ArticleDetail';
import UserSearch from './components/UserSearch';
import UserHome from './components/UserHome';
import ArticleEdit from './components/ArticleEdit';
import AIChat from './components/AIChat';
import CrawlerNote from './components/CrawlerNote';
import Resume from './components/Resume';

function Navigation() {
  const location = useLocation();
  const navigate = useNavigate();
  const token = localStorage.getItem('token');
  const [more, setMore] = React.useState(false);
  React.useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const sync = () => {
      const focused = document.activeElement;
      const editing = focused && ['INPUT','TEXTAREA','SELECT'].includes(focused.tagName);
      const keyboard = editing && vv.scale <= 1.05 && window.innerHeight - vv.height > 120;
      document.documentElement.classList.toggle('keyboard-open', Boolean(keyboard));
      document.documentElement.style.setProperty('--visible-height', vv.height + 'px');
    };
    vv.addEventListener('resize', sync);
    document.addEventListener('focusin', sync);
    document.addEventListener('focusout', sync);
    sync();
    return () => { vv.removeEventListener('resize', sync); document.removeEventListener('focusin', sync); document.removeEventListener('focusout', sync); document.documentElement.classList.remove('keyboard-open'); document.documentElement.style.removeProperty('--visible-height'); };
  }, []);
  React.useEffect(() => setMore(false), [location.pathname]);
  React.useEffect(() => {
    if (!more) return;
    const close = (e) => { if (e.key === 'Escape') setMore(false); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [more]);
  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('username');
    setMore(false);
    navigate('/login');
  };
  const links = [
    { to: '/blog', label: '博客', Icon: BookOpen },
    { to: '/crawler-note', label: '网页笔记', Icon: Globe },
    { to: '/ai', label: '研究', Icon: Bot },
    { to: token ? '/publish' : '/login', label: token ? '新建' : '登录', Icon: token ? PenLine : LogIn },
  ];
  const secondary = [
    { to: '/resume', label: '个人简历', Icon: FileText },
    { to: '/search', label: '搜索用户', Icon: Search },
    ...(!token ? [{ to: '/register', label: '注册账号', Icon: UserPlus }] : []),
  ];
  const item = ({to, label, Icon}) => (
    <NavLink key={to} to={to} className={({isActive}) => 'shell-link' + (isActive ? ' active' : '')}>
      <Icon size={20} aria-hidden="true"/><span>{label}</span>
    </NavLink>
  );
  return <>
    <header className="mobile-header">
      <Link className="shell-brand" to="/blog">MyBlog</Link>
      <Link className="shell-icon" to="/search" aria-label="搜索用户"><Search size={21}/></Link>
    </header>
    <aside className="desktop-sidebar">
      <Link className="shell-brand" to="/blog">MyBlog</Link>
      <nav className="desktop-links" aria-label="主导航">{links.map(item)}<div className="shell-separator"/>{secondary.map(item)}</nav>
      {token && <button className="shell-link shell-logout" onClick={logout}><LogOut size={20}/>退出登录</button>}
    </aside>
    {more && <div className="mobile-more-layer">
      <button className="shell-backdrop" aria-label="关闭更多菜单" onClick={() => setMore(false)}/>
      <section className="mobile-more" id="mobile-more-menu" aria-label="更多功能">
        <div className="sheet-heading"><strong>更多功能</strong><button className="shell-icon" onClick={() => setMore(false)} aria-label="关闭"><X size={22}/></button></div>
        {secondary.map(item)}
        {token && <button className="shell-link shell-logout" onClick={logout}><LogOut size={20}/>退出登录</button>}
      </section>
    </div>}
    <nav className="mobile-tabs" aria-label="移动端导航">
      {links.map(item)}
      <button className={'shell-link' + (more ? ' active' : '')} aria-expanded={more} aria-controls="mobile-more-menu" onClick={() => setMore(v => !v)}><Menu size={20}/><span>更多</span></button>
    </nav>
  </>;
}

function App() {
  return (
    <Router>
      <Navigation />
      <main className="container app-content">
        <Routes>
          <Route path="/" element={localStorage.getItem('token') ? <ArticleList /> : <Resume />} />
          <Route path="/blog" element={<ArticleList />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/publish" element={<Publish />} />
          <Route path="/search" element={<UserSearch />} />
          <Route path="/crawler-note" element={<CrawlerNote />} />
          <Route path="/ai" element={<AIChat />} />
          <Route path="/resume" element={<Resume />} />
          <Route path="/user/:id" element={<UserHome />} />
          <Route path="/article/:id" element={<ArticleDetail />} />
          <Route path="/edit/:id" element={<ArticleEdit />} />
        </Routes>
      </main>
    </Router>
  );
}

export default App;
