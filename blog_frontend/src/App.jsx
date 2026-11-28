import React from 'react';
import { BrowserRouter as Router, Routes, Route, Link, NavLink, useLocation, useNavigate, Navigate } from 'react-router-dom';
import { BookOpen, Bot, PenLine, FileText, Globe, Menu, Search, PanelLeftClose, PanelLeftOpen, LogOut, LogIn, UserPlus } from 'lucide-react';
import Login from './components/Login';
import Register from './components/Register';
import ArticleList, { clearBlogSnapshot } from './components/ArticleList';
import Publish from './components/Publish';
import ArticleDetail from './components/ArticleDetail';
import UserSearch from './components/UserSearch';
import UserHome from './components/UserHome';
import ArticleEdit from './components/ArticleEdit';
import AIChat from './components/AIChat';
import CrawlerNote from './components/CrawlerNote';
import Resume from './components/Resume';
import { Modal, PageState } from './components/ui';
import { PwaProvider, InstallAction, UpdateBanner } from './components/Pwa';

function Navigation() {
  const location = useLocation();
  const navigate = useNavigate();
  const token = localStorage.getItem('token');
  const [more, setMore] = React.useState(false);
  const [collapsed, setCollapsed] = React.useState(() => localStorage.getItem('myblog-sidebar') === 'compact');
  React.useEffect(() => {
    document.documentElement.classList.toggle('sidebar-compact', collapsed);
    localStorage.setItem('myblog-sidebar', collapsed ? 'compact' : 'expanded');
    return () => document.documentElement.classList.remove('sidebar-compact');
  }, [collapsed]);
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
    const mq = window.matchMedia('(min-width: 900px)');
    const resize = () => { if (mq.matches) setMore(false); };
    mq.addEventListener('change', resize);
    return () => mq.removeEventListener('change', resize);
  }, []);
  const logout = () => {
    clearBlogSnapshot();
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
  const articleRoute = location.pathname.startsWith('/article/') || location.pathname.startsWith('/edit/');
  const item = ({to, label, Icon}) => (
    <NavLink key={to} to={to} title={label} aria-label={label} className={({isActive}) => 'shell-link' + (isActive || (to === '/blog' && articleRoute) ? ' active' : '')}>
      <Icon size={20} aria-hidden="true"/><span>{label}</span>
    </NavLink>
  );
  return <>
    <header className="mobile-header">
      <Link className="shell-brand" to="/blog">MyBlog</Link>
      <Link className="shell-icon" to="/search" aria-label="搜索用户"><Search size={21}/></Link>
    </header>
    <aside className="desktop-sidebar">
      <div className="sidebar-heading"><Link className="shell-brand" to="/blog" aria-label="MyBlog 首页"><span className="brand-full">MyBlog</span><span className="brand-compact">M</span></Link>
      <button className="shell-icon" aria-label={collapsed ? '展开侧边栏' : '折叠侧边栏'} aria-expanded={!collapsed} onClick={() => setCollapsed(v => !v)}>{collapsed ? <PanelLeftOpen size={19}/> : <PanelLeftClose size={19}/>}</button></div>
      <nav className="desktop-links" aria-label="主导航">{links.map(item)}<div className="shell-separator"/>{secondary.map(item)}<InstallAction/></nav>
      {token && <button className="shell-link shell-logout" aria-label="退出登录" title="退出登录" onClick={logout}><LogOut size={20}/><span>退出登录</span></button>}
    </aside>
    <Modal id="mobile-more-menu" open={more} onClose={() => setMore(false)} title="更多功能">
      <div className="ui-menu-list">{secondary.map(item)}<InstallAction/>
      {token && <button className="shell-link shell-logout" onClick={logout}><LogOut size={20}/><span>退出登录</span></button>}</div>
    </Modal>
    <nav className="mobile-tabs" aria-label="移动端导航">
      {links.map(item)}
      <button className={'shell-link' + (more ? ' active' : '')} aria-expanded={more} aria-controls={more ? "mobile-more-menu" : undefined} onClick={() => setMore(v => !v)}><Menu size={20}/><span>更多</span></button>
    </nav>
  </>;
}

function RouteScroll() {
  const { pathname } = useLocation();
  React.useLayoutEffect(() => { if (pathname !== '/blog') window.scrollTo(0, 0); }, [pathname]);
  return null;
}

function Landing() {
  return <Navigate replace to={localStorage.getItem('token') ? '/blog' : '/resume'} />;
}

function App() {
  return (
    <PwaProvider><Router>
      <RouteScroll />
      <Navigation />
      <main className="container app-content">
        <Routes>
          <Route path="/" element={<Landing />} />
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
          <Route path="*" element={<PageState title="页面不存在" description="该页面可能已经移动或删除。"><Link className="btn" to="/blog">返回博客</Link></PageState>} />
        </Routes>
      </main>
      <UpdateBanner/>
    </Router></PwaProvider>
  );
}

export default App;
