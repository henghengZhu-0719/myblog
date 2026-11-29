import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { Modal, Button } from './ui';
import { useLocation } from 'react-router-dom';

const PwaContext = createContext(null);
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

export function PwaProvider({ children }) {
  const [installed, setInstalled] = useState(standalone);
  const [prompt, setPrompt] = useState(null);
  const [help, setHelp] = useState(false);
  const [waiting, setWaiting] = useState(null);
  const [updateStatus, setUpdateStatus] = useState('');
  const activating = useRef(false);
  useEffect(() => {
    const install = e => { e.preventDefault(); setPrompt(e); };
    const done = () => { setInstalled(true); setPrompt(null); setHelp(false); };
    const mq = window.matchMedia('(display-mode: standalone)');
    const display = () => setInstalled(standalone());
    window.addEventListener('beforeinstallprompt', install);
    window.addEventListener('appinstalled', done);
    mq.addEventListener('change', display);
    return () => { window.removeEventListener('beforeinstallprompt', install); window.removeEventListener('appinstalled', done); mq.removeEventListener('change', display); };
  }, []);
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !window.isSecureContext) return;
    let active = true;
    let registration;
    let installing;
    const inspect = () => { if (active && registration?.waiting && navigator.serviceWorker.controller) setWaiting(registration.waiting); };
    const onFound = () => {
      installing?.removeEventListener('statechange', inspect);
      installing = registration.installing;
      installing?.addEventListener('statechange', inspect);
      inspect();
    };
    const onController = () => { if (activating.current) window.location.reload(); };
    const check = () => { if (document.visibilityState === 'visible') registration?.update().catch(() => {}); };
    navigator.serviceWorker.addEventListener('controllerchange', onController);
    document.addEventListener('visibilitychange', check);
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(reg => {
      if (!active) return;
      registration = reg;
      reg.addEventListener('updatefound', onFound);
      onFound();
    }).catch(console.warn);
    return () => {
      active = false;
      registration?.removeEventListener('updatefound', onFound);
      installing?.removeEventListener('statechange', inspect);
      navigator.serviceWorker.removeEventListener('controllerchange', onController);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  const install = async () => {
    if (!prompt) { setHelp(true); return; }
    try { await prompt.prompt(); await prompt.userChoice; } catch { setHelp(true); }
    finally { setPrompt(null); }
  };
  const update = () => {
    if (!waiting || activating.current) return;
    activating.current = true;
    setUpdateStatus('正在更新…');
    try { waiting.postMessage({ type: 'ACTIVATE_UPDATE' }); } catch { activating.current = false; setUpdateStatus(''); }
  };
  return <PwaContext.Provider value={{ installed, install, help, setHelp, waiting, update, updateStatus }}>{children}</PwaContext.Provider>;
}
export function InstallAction() {
  const pwa = useContext(PwaContext);
  if (pwa.installed) return null;
  return <button className="shell-link" title="安装 MyBlog" aria-label="安装 MyBlog" onClick={pwa.install}><Download size={20}/><span>安装应用</span></button>;
}
export function UpdateBanner() {
  const pwa = useContext(PwaContext);
  const { pathname } = useLocation();
  const [dismissed, setDismissed] = useState(null);
  const editing = pathname === '/publish' || pathname.startsWith('/edit/') || pathname === '/expenses' || pathname === '/ai' || pathname === '/crawler-note';
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return <>
    <Modal open={pwa.help} onClose={() => pwa.setHelp(false)} title="安装 MyBlog" actions={<Button onClick={() => pwa.setHelp(false)}>知道了</Button>}>
      {!window.isSecureContext ? <p>安装需要 HTTPS 安全连接，请使用 HTTPS 地址访问本站。</p> : ios ? <p>在 Safari 打开 MyBlog，点击分享按钮，选择“添加到主屏幕”，然后点击添加。</p> : <p>打开浏览器菜单，选择“安装应用”或“添加到主屏幕”。如果没有该选项，当前浏览器可能不支持安装。</p>}
    </Modal>
    {pwa.waiting && dismissed !== pwa.waiting && !editing && <div className="pwa-update" role="status"><RefreshCw size={18}/><span>{pwa.updateStatus || 'MyBlog 有新版本'}</span><Button disabled={!!pwa.updateStatus} onClick={pwa.update}>更新</Button><Button variant="secondary" disabled={!!pwa.updateStatus} onClick={() => setDismissed(pwa.waiting)}>稍后</Button></div>}
  </>;
}
