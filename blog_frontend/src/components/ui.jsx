import React, { useEffect, useRef, useId } from 'react';
import { Loader2, AlertCircle, FileText, CheckCircle2, X } from 'lucide-react';

export function Button({ variant = 'primary', busy = false, disabled, children, className = '', type = 'button', ...props }) {
  return <button {...props} type={type} disabled={disabled || busy} aria-busy={busy || undefined} className={'ui-button ui-button-' + variant + ' ' + className}>
    {busy && <Loader2 size={17} className="ui-spinner" aria-hidden="true"/>}{children}
  </button>;
}
export function Notice({ kind = 'error', children, onDismiss }) {
  const Icon = kind === 'success' ? CheckCircle2 : AlertCircle;
  return <div className={'ui-notice ui-notice-' + kind} role={kind === 'error' ? 'alert' : 'status'}>
    <Icon size={18} aria-hidden="true"/><div className="ui-notice-body">{children}</div>
    {onDismiss && <button type="button" className="ui-icon-button" aria-label="关闭提示" onClick={onDismiss}><X size={18}/></button>}
  </div>;
}
export function PageState({ kind = 'empty', title, description, children }) {
  const Icon = kind === 'loading' ? Loader2 : kind === 'error' ? AlertCircle : FileText;
  return <div className={'ui-state ui-state-' + kind} role={kind === 'error' ? 'alert' : 'status'} aria-busy={kind === 'loading' || undefined}>
    <Icon size={30} className={kind === 'loading' ? 'ui-spinner' : ''} aria-hidden="true"/>
    <div className="ui-state-title">{title}</div>{description && <p>{description}</p>}
    {children && <div className="ui-state-actions">{children}</div>}
  </div>;
}
export function Modal({ id, open, onClose, title, children, actions, busy = false, variant = 'sheet' }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    const active = document.activeElement;
    const previous = document.body.style.overflow;
    if (!el.open) el.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      if (el.open) el.close();
      document.body.style.overflow = previous;
      if (active?.isConnected) active.focus({ preventScroll: true });
    };
  }, [open]);
  return <dialog id={id} ref={ref} className={'ui-dialog ui-dialog-' + variant} aria-labelledby={titleId}
    onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}
    onClick={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
    <section className="ui-dialog-content">
      <header className="ui-dialog-header"><h2 id={titleId}>{title}</h2><button type="button" className="ui-icon-button" disabled={busy} aria-label="关闭弹窗" onClick={onClose}><X size={20}/></button></header>
      <div className="ui-dialog-body">{children}</div>
      {actions && <footer className="ui-dialog-actions">{actions}</footer>}
    </section>
  </dialog>;
}
export function ConfirmDialog({ open, onClose, onConfirm, title, description, confirmLabel = '确认', busy = false, error }) {
  return <Modal open={open} onClose={onClose} title={title} busy={busy} actions={<>
    <Button variant="secondary" disabled={busy} onClick={onClose}>取消</Button>
    <Button variant="danger" busy={busy} onClick={onConfirm}>{confirmLabel}</Button>
  </>}>{description && <p>{description}</p>}{error && <Notice>{error}</Notice>}</Modal>;
}
