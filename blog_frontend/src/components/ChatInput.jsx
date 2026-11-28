import React, { useLayoutEffect, useRef } from 'react';
export default function ChatInput({ value, onChange, label, placeholder, disabled }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 144) + 'px';
  }, [value]);
  return <textarea ref={ref} className="chat-input" rows={1} aria-label={label} placeholder={placeholder} disabled={disabled} value={value}
    onChange={e => onChange(e.target.value)}
    onKeyDown={e => {
      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229 && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
        e.preventDefault(); if (value.trim()) e.currentTarget.form?.requestSubmit();
      }
    }}/>;
}
