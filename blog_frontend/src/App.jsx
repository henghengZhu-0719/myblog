import React from 'react';
import { BrowserRouter as Router, Routes, Route, Link, NavLink, useLocation, Navigate, Outlet } from 'react-router-dom';
import { BookOpen, Bot, PenLine, FileText, Wallet, Ellipsis, Search, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import ArticleList from './components/ArticleList';
import Publish from './components/Publish';
import ArticleDetail from './components/ArticleDetail';
import UserSearch from './components/UserSearch';
import UserHome from './components/UserHome';
import ArticleEdit from './components/ArticleEdit';
import AIChat from './components/AIChat';
import CrawlerNote from './components/CrawlerNote';
import Expenses from './components/Expenses';
import Resume from './components/Resume';
import { Modal, PageState } from './components/ui';
import { PwaProvider, InstallAction, UpdateBanner } from './components/Pwa';
import { getAccess } from './api';

function Navigation({ canManage }) {
  const location = useLocation();
  const [menuOpen, setMenuOpen] = React.useState(false);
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
  React.useEffect(() => setMenuOpen(false), [location.pathname]);
  React.useEffect(() => {
    const mq = window.matchMedia('(min-width: 900px)');
    const resize = () => { if (mq.matches) setMenuOpen(false); };
    mq.addEventListener('change', resize);
    return () => mq.removeEventListener('change', resize);
  }, []);
  const links = [
    { to: '/blog', label: '博客', Icon: BookOpen },
    ...(canManage ? [{ to: '/ai', label: '研究', Icon: Bot }] : []),
    { to: '/expenses', label: '记账', Icon: Wallet },
    ...(canManage ? [{ to: '/publish', label: '新建', Icon: PenLine }] : []),
  ];
  const secondary = [
    { to: '/resume', label: '个人简历', Icon: FileText },
    { to: '/search', label: '搜索用户', Icon: Search },
  ];
  const articleRoute = location.pathname.startsWith('/article/') || location.pathname.startsWith('/edit/');
  const item = ({to, label, Icon}) => (
    <NavLink key={to} to={to} title={label} aria-label={label} className={({isActive}) => 'shell-link' + (isActive || (to === '/blog' && articleRoute) || (to === '/ai' && location.pathname === '/crawler-note') ? ' active' : '')}>
      <Icon size={20} aria-hidden="true"/><span>{label}</span>
    </NavLink>
  );
  return <>
    <aside className="desktop-sidebar">
      <div className="sidebar-heading"><Link className="shell-brand" to="/blog" aria-label="MyBlog 首页"><span className="brand-full">MyBlog</span><span className="brand-compact">M</span></Link>
      <button className="shell-icon" aria-label={collapsed ? '展开侧边栏' : '折叠侧边栏'} aria-expanded={!collapsed} onClick={() => setCollapsed(v => !v)}>{collapsed ? <PanelLeftOpen size={19}/> : <PanelLeftClose size={19}/>}</button></div>
      <nav className="desktop-links" aria-label="主导航">{links.map(item)}<div className="shell-separator"/>{secondary.map(item)}<InstallAction/></nav>
    </aside>
    <Modal id="mobile-more-menu" open={menuOpen} onClose={() => setMenuOpen(false)} title="更多">
      <div className="ui-menu-list">{secondary.map(item)}<InstallAction/></div>
    </Modal>
    {location.pathname === '/blog' && <button className="mobile-more shell-icon" type="button" aria-label="更多" onClick={() => setMenuOpen(true)}><Ellipsis size={20}/></button>}
    <nav className="mobile-tabs" aria-label="移动端导航">
      {links.map(item)}
    </nav>
  </>;
}

function RouteScroll() {
  const { pathname } = useLocation();
  React.useLayoutEffect(() => { if (pathname !== '/blog') window.scrollTo(0, 0); }, [pathname]);
  return null;
}

function ManagementRoutes({ access }) {
  if (access === null) return <PageState kind="loading" title="正在确认管理权限…" />;
  if (access) return <Outlet />;
  return <PageState title="此页面仅供站主管理">
    <Link className="btn" to="/blog">返回博客</Link>
  </PageState>;
}

function App() {
  const [access, setAccess] = React.useState(null);
  React.useEffect(() => {
    const controller = new AbortController();
    getAccess(controller.signal)
      .then(({ data }) => {
        if (!controller.signal.aborted) setAccess(data?.can_manage === true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setAccess(false);
      });
    return () => controller.abort();
  }, []);
  const canManage = access === true;

  return (
    <PwaProvider><Router>
      <RouteScroll />
      <Navigation canManage={canManage} />
      <main className="container app-content">
        <Routes>
          <Route path="/" element={<Navigate replace to="/blog" />} />
          <Route path="/blog" element={<ArticleList canManage={canManage} />} />
          <Route path="/login" element={<Navigate replace to="/blog" />} />
          <Route path="/register" element={<Navigate replace to="/blog" />} />
          <Route path="/search" element={<UserSearch />} />
          <Route path="/expenses" element={<Expenses canManage={canManage} />} />
          <Route path="/resume" element={<Resume />} />
          <Route path="/user/:id" element={<UserHome />} />
          <Route path="/article/:id" element={<ArticleDetail />} />
          <Route element={<ManagementRoutes access={access} />}>
            <Route path="/publish" element={<Publish />} />
            <Route path="/crawler-note" element={<CrawlerNote />} />
            <Route path="/ai" element={<AIChat />} />
            <Route path="/edit/:id" element={<ArticleEdit />} />
          </Route>
          <Route path="*" element={<PageState title="页面不存在" description="该页面可能已经移动或删除。"><Link className="btn" to="/blog">返回博客</Link></PageState>} />
        </Routes>
      </main>
      <UpdateBanner/>
    </Router></PwaProvider>
  );
}

export default App;
