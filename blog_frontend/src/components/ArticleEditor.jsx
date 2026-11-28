import React, { useEffect, useRef, useState } from 'react';
import { Notice, ConfirmDialog } from './ui';
import { useNavigate } from 'react-router-dom';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowLeft,
  Maximize2,
  Minimize2,
  Bold,
  Italic,
  Heading2,
  Heading3,
  Quote,
  Code,
  List,
  Link2,
  ImagePlus,
  Columns2,
  Eye,
  PenLine,
  Upload,
  X,
  Loader2,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { uploadEditorImage } from '../api';

function ArticleEditor({
  mode = 'create',
  initialTitle = '',
  initialContent = '',
  initialCover = '',
  draftKey = '',
  submitLabel = '发布文章',
  onSubmit,
}) {
  const navigate = useNavigate();
  const [title, setTitle] = useState(initialTitle);
  const [content, setContent] = useState(initialContent);
  const [cover, setCover] = useState(initialCover);
  const [viewMode, setViewMode] = useState(() => (window.innerWidth <= 900 ? 'edit' : 'split'));
  const [showCoverPanel, setShowCoverPanel] = useState(Boolean(initialCover));
  const [submitting, setSubmitting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [notice, setNotice] = useState(null);
  const [clearOpen, setClearOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [draftStatus, setDraftStatus] = useState('');

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 900px)');
    const handleResize = () => { if (mq.matches) setViewMode(v => v === 'split' ? 'edit' : v); };
    mq.addEventListener('change', handleResize);
    return () => mq.removeEventListener('change', handleResize);
  }, []);

  const textareaRef = useRef(null);
  const selection = useRef({ start: 0, end: 0 });
  const latestContent = useRef(content);
  latestContent.current = content;
  const rememberSelection = () => {
    const el = textareaRef.current;
    if (el) selection.current = { start: el.selectionStart, end: el.selectionEnd };
  };
  useEffect(() => {
    if (!expanded) return;
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const key = e => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) setExpanded(false); };
    window.addEventListener('keydown', key);
    return () => { document.body.style.overflow = old; window.removeEventListener('keydown', key); };
  }, [expanded]);
  const inlineImageInputRef = useRef(null);
  const coverImageInputRef = useRef(null);

  // 初始化恢复本地草稿（仅新建模式）
  useEffect(() => {
    if (!draftKey || mode !== 'create') return;
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved.title || saved.content || saved.cover) {
          setTitle(saved.title || '');
          setContent(saved.content || '');
          setCover(saved.cover || '');
          if (saved.cover) setShowCoverPanel(true);
          setDraftStatus('已恢复草稿');
        }
      }
    } catch {
      // ignore corrupted draft
    }
  }, [draftKey, mode]);

  // 自动防抖保存草稿
  useEffect(() => {
    if (!draftKey || mode !== 'create') return;
    if (!title && !content && !cover) {
      localStorage.removeItem(draftKey);
      setDraftStatus('');
      return;
    }
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(
          draftKey,
          JSON.stringify({ title, content, cover, updatedAt: Date.now() })
        );
        setDraftStatus('草稿已保存');
      } catch {
        // ignore quota errors
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [title, content, cover, draftKey, mode]);

  const charCount = content.replace(/\s+/g, '').length;
  const readMinutes = Math.max(1, Math.ceil(charCount / 400));

  const insertAtCursor = (before, after = '', placeholder = '', range = selection.current) => {
    const current = latestContent.current;
    const start = Math.min(range.start, current.length);
    const end = Math.min(Math.max(start, range.end), current.length);
    const selected = current.slice(start, end) || placeholder;
    const nextContent = current.slice(0, start) + before + selected + after + current.slice(end);
    latestContent.current = nextContent;
    setContent(nextContent);
    if (viewMode === 'preview') setViewMode('edit');
    const cursorStart = start + before.length;
    const cursorEnd = cursorStart + selected.length;
    selection.current = { start: cursorStart, end: cursorEnd };
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) { el.focus({ preventScroll: true }); el.setSelectionRange(cursorStart, cursorEnd); }
    });
  };

  const handleUploadInlineImage = async (file) => {
    if (!file || uploadingImage) return;
    const originalContent = latestContent.current;
    const range = { ...selection.current };
    setUploadingImage(true);
    setNotice(null);
    try {
      const res = await uploadEditorImage(file);
      const url = res.data.url;
      const target = originalContent === latestContent.current ? range : selection.current;
      insertAtCursor(`\n![${file.name.replace(/\.[^.]+$/, '') || '图片'}](${url})\n`, '', '', { start: target.end, end: target.end });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err.response?.data?.detail || '图片上传失败，请重试',
      });
    } finally {
      setUploadingImage(false);
    }
  };

  const handleUploadCover = async (file) => {
    if (!file) return;
    setUploadingCover(true);
    setNotice(null);
    try {
      const res = await uploadEditorImage(file);
      setCover(res.data.url);
      setShowCoverPanel(true);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err.response?.data?.detail || '封面上传失败，请重试',
      });
    } finally {
      setUploadingCover(false);
    }
  };

  const handlePaste = (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          handleUploadInlineImage(file);
          return;
        }
      }
    }
  };

  const handleKeyDown = (e) => {
    if (e.nativeEvent?.isComposing) return;
    if (e.key === 'Tab' && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      insertAtCursor('  ', '', '', { start: e.currentTarget.selectionStart, end: e.currentTarget.selectionEnd });
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      insertAtCursor('**', '**', '加粗文字');
    } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      handleFormSubmit();
    }
  };

  const handleFormSubmit = async (e) => {
    if (e) e.preventDefault();
    if (submitting) return;
    if (!title.trim()) {
      setNotice({ type: 'error', text: '请输入文章标题' });
      return;
    }
    if (!content.trim()) {
      setNotice({ type: 'error', text: '请输入文章正文内容' });
      return;
    }

    setSubmitting(true);
    setNotice(null);
    try {
      await onSubmit({
        title: title.trim(),
        content,
        cover: cover.trim(),
      });
      if (draftKey && mode === 'create') {
        localStorage.removeItem(draftKey);
      }
    } catch (err) {
      setNotice({
        type: 'error',
        text: err.response?.data?.detail || (mode === 'create' ? '发布文章失败，请重试' : '保存修改失败，请重试'),
      });
      setSubmitting(false);
    }
  };

  const clearDraft = () => {
    setTitle('');
    setContent('');
    setCover('');
    if (draftKey) localStorage.removeItem(draftKey);
    setDraftStatus('');
    setNotice(null);
  };

  const toolbarButtons = [
    { icon: Bold, label: '加粗 (⌘B)', action: () => insertAtCursor('**', '**', '加粗文字') },
    { icon: Italic, label: '斜体', action: () => insertAtCursor('*', '*', '斜体文字') },
    { icon: Heading2, label: '二级标题', action: () => insertAtCursor('\n## ', '', '二级标题') },
    { icon: Heading3, label: '三级标题', action: () => insertAtCursor('\n### ', '', '三级标题') },
    { icon: Quote, label: '引用', action: () => insertAtCursor('\n> ', '', '引用内容') },
    { icon: Code, label: '代码块', action: () => insertAtCursor('\n```\n', '\n```\n', '代码内容') },
    { icon: List, label: '无序列表', action: () => insertAtCursor('\n- ', '', '列表项') },
    { icon: Link2, label: '链接', action: () => insertAtCursor('[', '](https://)', '链接文字') },
  ];

  return (
    <div className={`editor-shell${expanded ? " editor-expanded" : ""}`}>
      <ConfirmDialog open={clearOpen} onClose={() => setClearOpen(false)} onConfirm={() => { clearDraft(); setClearOpen(false); }} title="清空草稿？" description="当前标题、正文和封面将被清空，此操作无法撤销。" confirmLabel="清空草稿"/>
      {/* 顶部吸顶操作栏 */}
      <div className="editor-header">
        <button
          type="button"
          className="editor-back-btn"
          onClick={() => navigate(-1)}
          title="返回"
        >
          <ArrowLeft size={18} />
          <span className="editor-back-text">返回</span>
        </button>

        <input
          type="text"
          aria-label="文章标题"
          className="editor-title-input"
          placeholder="请输入文章标题..."
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={200}
        />

        <div className="editor-header-actions">
          <button type="button" className="editor-back-btn editor-expand-btn" aria-label={expanded ? "退出全屏" : "全屏编辑"} aria-pressed={expanded} onClick={() => setExpanded(v => !v)}>{expanded ? <Minimize2 size={18}/> : <Maximize2 size={18}/>}</button>
          <div className="editor-stats">
            <span>{charCount} 字</span>
            <span>·</span>
            <span>约 {readMinutes} 分钟</span>
            {draftStatus && (
              <>
                <span>·</span>
                <span className="editor-draft-badge">
                  <CheckCircle2 size={12} /> {draftStatus}
                </span>
              </>
            )}
          </div>

          {mode === 'create' && (title || content || cover) && (
            <button
              type="button"
              className="editor-ghost-btn"
              onClick={() => setClearOpen(true)}
              title="清空草稿"
            >
              清空
            </button>
          )}

          <button
            type="button"
            className="editor-submit-btn"
            onClick={handleFormSubmit}
            disabled={submitting}
          >
            {submitting ? <Loader2 size={16} className="editor-spin" /> : null}
            {submitting ? '提交中...' : submitLabel}
          </button>
        </div>
      </div>

      {/* 错误或状态提示条 */}
      {notice && <Notice kind={notice.type} onDismiss={() => setNotice(null)}>{notice.text}</Notice>}

      {/* 工具栏 + 视图切换 */}
      <div className="editor-toolbar">
        <div className="editor-toolbar-left">
          {toolbarButtons.map(({ icon: Icon, label, action }) => (
            <button
              key={label}
              type="button"
              className="editor-tool-btn"
              title={label}
              aria-label={label}
              onPointerDown={rememberSelection}
              onMouseDown={e => e.preventDefault()}
              onClick={action}
            >
              <Icon size={16} />
            </button>
          ))}

          <span className="editor-tool-divider" />

          <button
            type="button"
            className="editor-tool-btn editor-tool-btn-text"
            title="上传并插入本地图片（也支持直接在编辑区 Ctrl+V 粘贴截图）"
            onPointerDown={rememberSelection}
            onClick={() => inlineImageInputRef.current?.click()}
            disabled={uploadingImage}
          >
            {uploadingImage ? <Loader2 size={15} className="editor-spin" /> : <ImagePlus size={16} />}
            <span>{uploadingImage ? '上传中...' : '插图'}</span>
          </button>
          <input
            ref={inlineImageInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleUploadInlineImage(f);
              e.target.value = '';
            }}
          />
        </div>

        <div className="editor-mode-switch">
          <button
            type="button"
            className={viewMode === 'edit' ? 'active' : ''}
            aria-pressed={viewMode === 'edit'}
            onClick={() => setViewMode('edit')}
          >
            <PenLine size={14} /> 编辑
          </button>
          <button
            type="button"
            className={`editor-split-tab ${viewMode === 'split' ? 'active' : ''}`}
            aria-pressed={viewMode === 'split'}
            onClick={() => setViewMode('split')}
          >
            <Columns2 size={14} /> 分屏
          </button>
          <button
            type="button"
            className={viewMode === 'preview' ? 'active' : ''}
            aria-pressed={viewMode === 'preview'}
            onClick={() => setViewMode('preview')}
          >
            <Eye size={14} /> 预览
          </button>
        </div>
      </div>

      {/* 主体：编辑区 + 实时预览区 */}
      <div className={`editor-workspace mode-${viewMode}`}>
        {viewMode !== 'preview' && (
          <div className="editor-pane editor-pane-input">
            <textarea
              ref={textareaRef}
              className="editor-textarea"
              aria-label="Markdown 正文"
              onSelect={rememberSelection}
              onBlur={rememberSelection}
              placeholder="开始用 Markdown 创作...&#10;&#10;支持快捷键：⌘/Ctrl+B 加粗，Tab 缩进，直接粘贴截图自动上传，⌘/Ctrl+Enter 发布"
              value={content}
              onChange={(e) => { latestContent.current = e.target.value; setContent(e.target.value); rememberSelection(); }}
              onPaste={handlePaste}
              onKeyDown={handleKeyDown}
            />
          </div>
        )}

        {viewMode !== 'edit' && (
          <div className="editor-pane editor-pane-preview">
            {title && <h1 className="editor-preview-title">{title}</h1>}
            {content.trim() ? (
              <div className="markdown-content">
                <Markdown remarkPlugins={[remarkGfm]}>{content}</Markdown>
              </div>
            ) : (
              <div className="editor-preview-empty">实时预览区：输入 Markdown 内容后将在此即时渲染</div>
            )}
          </div>
        )}
      </div>

      {/* 底部封面图配置抽屉 */}
      <div className="editor-cover-bar">
        <button
          type="button"
          className="editor-cover-toggle"
          onClick={() => setShowCoverPanel((v) => !v)}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <ImagePlus size={15} />
            封面图片设置（可选）
            {cover && <span className="editor-cover-tag">已设置</span>}
          </span>
          {showCoverPanel ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {showCoverPanel && (
          <div className="editor-cover-content">
            <div className="editor-cover-controls">
              <div className="editor-cover-input-row">
                <input
                  type="text"
                  placeholder="粘贴封面图片链接，或点击右侧上传本地图片..."
                  value={cover}
                  onChange={(e) => setCover(e.target.value)}
                  style={{ margin: 0, flex: 1 }}
                />
                <button
                  type="button"
                  className="editor-upload-cover-btn"
                  onClick={() => coverImageInputRef.current?.click()}
                  disabled={uploadingCover}
                >
                  {uploadingCover ? <Loader2 size={15} className="editor-spin" /> : <Upload size={15} />}
                  {uploadingCover ? '上传中...' : '上传本地图'}
                </button>
                {cover && (
                  <button
                    type="button"
                    className="editor-clear-cover-btn"
                    onClick={() => setCover('')}
                    title="移除封面"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>
              <input
                ref={coverImageInputRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadCover(f);
                  e.target.value = '';
                }}
              />
              <small style={{ color: 'var(--text-secondary)' }}>
                建议 16:9 横图，将作为文章列表卡片封面展示。
              </small>
            </div>

            {cover && (
              <div className="editor-cover-preview">
                <img src={cover} alt="封面预览" />
              </div>
            )}
          </div>
        )}
      </div>

      <style>{`
        .editor-shell {
          background: var(--bg-main);
          border: 1px solid var(--border);
          border-radius: 14px;
          box-shadow: var(--shadow);
          overflow: hidden;
          display: flex;
          flex-direction: column;
        }
        .editor-header {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          padding: 0.85rem 1.25rem;
          border-bottom: 1px solid var(--border);
          background: var(--bg-main);
          position: sticky;
          top: 0;
          z-index: 20;
        }
        .editor-back-btn {
          width: auto;
          margin: 0;
          padding: 0.45rem 0.75rem;
          background: var(--bg-card);
          color: var(--text-primary);
          border: 1px solid var(--border);
          border-radius: 8px;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          font-size: 0.875rem;
          flex-shrink: 0;
        }
        .editor-back-btn:hover {
          border-color: var(--primary);
          color: var(--primary);
          background: var(--bg-hover);
        }
        .editor-title-input {
          flex: 1;
          margin: 0 !important;
          border: none !important;
          background: transparent !important;
          font-size: 1.35rem !important;
          font-weight: 700;
          padding: 0.35rem 0.5rem !important;
          color: var(--text-primary);
          box-shadow: none !important;
          min-width: 120px;
        }
        .editor-title-input:focus {
          outline: 2px solid var(--primary); outline-offset: -2px;
        }
        .editor-header-actions {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          flex-shrink: 0;
        }
        .editor-stats {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 0.82rem;
          color: var(--text-secondary);
          white-space: nowrap;
        }
        .editor-draft-badge {
          display: inline-flex;
          align-items: center;
          gap: 3px;
          color: var(--success-text);
        }
        .editor-ghost-btn {
          width: auto;
          margin: 0;
          padding: 0.45rem 0.8rem;
          background: transparent;
          color: var(--text-secondary);
          border: 1px solid var(--border);
          border-radius: 8px;
          font-size: 0.85rem;
        }
        .editor-ghost-btn:hover {
          color: var(--primary);
          border-color: var(--primary);
          background: var(--accent-soft);
        }
        .editor-submit-btn {
          width: auto;
          margin: 0;
          padding: 0.55rem 1.25rem;
          background: var(--action-bg);
          color: var(--on-action);
          border: none;
          border-radius: 8px;
          font-size: 0.92rem;
          font-weight: 600;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          white-space: nowrap;
        }
        .editor-submit-btn:hover:not(:disabled) {
          background: var(--action-hover);
          transform: none;
          box-shadow: none;
        }
        .editor-submit-btn:disabled {
          opacity: 0.65;
          cursor: not-allowed;
        }
        .editor-notice {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 0.65rem 1.25rem;
          font-size: 0.88rem;
          border-bottom: 1px solid var(--border);
        }
        .editor-notice.error {
          background: var(--danger-bg);
          color: var(--danger-text);
        }
        .editor-notice-close {
          width: auto;
          margin: 0;
          padding: 2px;
          background: transparent;
          color: inherit;
          border: none;
        }
        .editor-toolbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 0.5rem;
          padding: 0.5rem 1rem;
          background: var(--bg-card);
          border-bottom: 1px solid var(--border);
        }
        .editor-toolbar-left {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 4px;
        }
        .editor-tool-btn {
          width: auto;
          margin: 0;
          padding: 0.4rem 0.5rem;
          background: transparent;
          color: var(--text-primary);
          border: 1px solid transparent;
          border-radius: 6px;
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: 0.84rem;
        }
        .editor-tool-btn:hover:not(:disabled) {
          background: var(--bg-main);
          border-color: var(--border);
          color: var(--primary);
        }
        .editor-tool-btn-text {
          padding: 0.4rem 0.65rem;
        }
        .editor-tool-divider {
          width: 1px;
          height: 18px;
          background: var(--border);
          margin: 0 4px;
        }
        .editor-mode-switch {
          display: inline-flex;
          background: var(--bg-main);
          border: 1px solid var(--border);
          border-radius: 8px;
          padding: 2px;
          gap: 2px;
        }
        .editor-mode-switch button {
          width: auto;
          margin: 0;
          padding: 0.35rem 0.7rem;
          background: transparent;
          color: var(--text-secondary);
          border: none;
          border-radius: 6px;
          font-size: 0.82rem;
          display: inline-flex;
          align-items: center;
          gap: 4px;
        }
        .editor-mode-switch button.active {
          background: var(--action-bg);
          color: var(--on-action);
        }
        .editor-workspace {
          display: grid;
          min-height: 50dvh;
          max-height: 70dvh;
        }
        .editor-workspace.mode-split {
          grid-template-columns: 1fr 1fr;
        }
        .editor-workspace.mode-edit,
        .editor-workspace.mode-preview {
          grid-template-columns: 1fr;
        }
        .editor-pane {
          overflow-y: auto;
          height: 100%;
        }
        .editor-pane-input {
          border-right: 1px solid var(--border);
          display: flex;
        }
        .editor-workspace.mode-edit .editor-pane-input {
          border-right: none;
        }
        .editor-textarea {
          width: 100%;
          min-height: 62vh;
          margin: 0 !important;
          padding: 1.25rem 1.5rem !important;
          border: none !important;
          border-radius: 0 !important;
          resize: none;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 0.96rem;
          line-height: 1.75;
          background: var(--bg-main);
          color: var(--text-primary);
          box-shadow: none !important;
        }
        .editor-textarea:focus {
          outline: 2px solid var(--primary); outline-offset: -2px;
        }
        .editor-pane-preview {
          padding: 1.25rem 1.75rem;
          background: var(--bg-main);
        }
        .editor-preview-title {
          margin: 0 0 1rem;
          padding-bottom: 0.75rem;
          border-bottom: 1px solid var(--border);
          font-size: 1.65rem;
          color: var(--text-primary);
        }
        .editor-preview-empty {
          color: var(--text-secondary);
          text-align: center;
          margin-top: 4rem;
          font-size: 0.92rem;
        }
        .editor-cover-bar {
          border-top: 1px solid var(--border);
          background: var(--bg-card);
        }
        .editor-cover-toggle {
          width: 100%;
          margin: 0;
          padding: 0.7rem 1.25rem;
          background: transparent;
          color: var(--text-primary);
          border: none;
          display: flex;
          align-items: center;
          justify-content: space-between;
          font-size: 0.88rem;
          font-weight: 500;
        }
        .editor-cover-tag {
          font-size: 0.75rem;
          padding: 0.1rem 0.5rem;
          border-radius: 999px;
          background: var(--success-bg);
          color: var(--success-text);
        }
        .editor-cover-content {
          padding: 0 1.25rem 1rem;
          display: flex;
          align-items: flex-start;
          gap: 1.25rem;
          flex-wrap: wrap;
        }
        .editor-cover-controls {
          flex: 1 1 320px;
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
        }
        .editor-cover-input-row {
          display: flex;
          gap: 0.5rem;
          align-items: center;
        }
        .editor-upload-cover-btn {
          width: auto;
          margin: 0;
          padding: 0.6rem 0.95rem;
          background: var(--bg-main);
          color: var(--text-primary);
          border: 1px solid var(--border);
          border-radius: 8px;
          display: inline-flex;
          align-items: center;
          gap: 5px;
          font-size: 0.85rem;
          white-space: nowrap;
        }
        .editor-upload-cover-btn:hover:not(:disabled) {
          border-color: var(--primary);
          color: var(--primary);
        }
        .editor-clear-cover-btn {
          width: auto;
          margin: 0;
          padding: 0.6rem;
          background: var(--danger-bg);
          color: var(--danger-text);
          border: none;
          border-radius: 8px;
          display: inline-flex;
          align-items: center;
        }
        .editor-cover-preview {
          width: 220px;
          aspect-ratio: 16 / 9;
          border-radius: 10px;
          overflow: hidden;
          border: 1px solid var(--border);
          background: var(--bg-main);
          flex-shrink: 0;
        }
        .editor-cover-preview img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }
        .editor-spin {
          animation: editorSpin 1s linear infinite;
        }
        @keyframes editorSpin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @media (max-width: 900px) {
          .editor-toolbar { flex-wrap: wrap; gap: 6px; }
          .editor-toolbar-left { overflow-x: auto; max-width: 100%; flex-wrap: nowrap; min-width: 0; }
          .editor-toolbar-left button { flex-shrink: 0; min-width: 44px; }
          .editor-workspace { max-height: none; min-height: 45dvh; }
          .editor-pane-input textarea { min-height: 45dvh; padding: 1rem !important; }
          .editor-header {
            flex-wrap: wrap;
            padding: 0.75rem 1rem;
          }
          .editor-stats,
          .editor-back-text,
          .editor-split-tab {
            display: none !important;
          }
          .editor-title-input {
            order: 3;
            width: 100%;
            flex-basis: 100%;
            font-size: 1.15rem !important;
            border-top: 1px solid var(--border) !important;
            padding-top: 0.65rem !important;
          }
          .editor-header-actions {
            margin-left: auto;
          }
          .editor-workspace.mode-split {
            grid-template-columns: 1fr;
          }
          .editor-pane-input {
            border-right: none;
          }
        }
      `}</style>
    </div>
  );
}

export default ArticleEditor;
