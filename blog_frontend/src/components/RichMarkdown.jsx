import React, { useEffect, useMemo, useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import ReactECharts from 'echarts-for-react';
import { BarChart3, Code2 } from 'lucide-react';
import './RichMarkdown.css';

function usePrefersDark() {
  const [dark, setDark] = useState(() =>
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e) => setDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return dark;
}

class ChartErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidUpdate(prevProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function applyThemeDefaults(rawOption, isDark) {
  const textColor = isDark ? '#eef0f4' : '#1a1a1a';
  const mutedColor = isDark ? '#a8afbb' : '#646b78';
  const gridLineColor = isDark ? '#343942' : '#e5e7eb';

  const patchAxis = (axis) => {
    if (!axis) return axis;
    const patchOne = (item) => {
      if (!item || typeof item !== 'object') return item;
      return {
        ...item,
        axisLabel: { color: mutedColor, ...(item.axisLabel || {}) },
        axisLine: {
          ...(item.axisLine || {}),
          lineStyle: { color: gridLineColor, ...(item.axisLine?.lineStyle || {}) },
        },
        splitLine: {
          ...(item.splitLine || {}),
          lineStyle: { color: gridLineColor, ...(item.splitLine?.lineStyle || {}) },
        },
      };
    };
    return Array.isArray(axis) ? axis.map(patchOne) : patchOne(axis);
  };

  const option = {
    ...rawOption,
    backgroundColor: 'transparent',
    textStyle: { color: textColor, ...(rawOption.textStyle || {}) },
  };

  if (rawOption.title) {
    if (Array.isArray(rawOption.title)) {
      option.title = rawOption.title.map((t) => ({
        ...t,
        textStyle: { color: textColor, ...(t?.textStyle || {}) },
        subtextStyle: { color: mutedColor, ...(t?.subtextStyle || {}) },
      }));
    } else if (typeof rawOption.title === 'object') {
      option.title = {
        ...rawOption.title,
        textStyle: { color: textColor, ...(rawOption.title.textStyle || {}) },
        subtextStyle: { color: mutedColor, ...(rawOption.title.subtextStyle || {}) },
      };
    }
  }

  if (rawOption.legend && typeof rawOption.legend === 'object' && !Array.isArray(rawOption.legend)) {
    option.legend = {
      ...rawOption.legend,
      textStyle: { color: mutedColor, ...(rawOption.legend.textStyle || {}) },
    };
  }

  if (rawOption.xAxis) option.xAxis = patchAxis(rawOption.xAxis);
  if (rawOption.yAxis) option.yAxis = patchAxis(rawOption.yAxis);

  if (!option.grid && (option.xAxis || option.yAxis)) {
    option.grid = { left: 16, right: 16, top: option.title ? 48 : 24, bottom: option.legend ? 38 : 20, containLabel: true };
  }

  return option;
}

function EChartsCodeBlock({ rawCode, streaming }) {
  const [showCode, setShowCode] = useState(false);
  const isDark = usePrefersDark();

  const parsed = useMemo(() => {
    const trimmed = (rawCode || '').trim();
    if (!trimmed) return { ok: false, incomplete: Boolean(streaming) };
    try {
      const obj = JSON.parse(trimmed);
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
        return { ok: false, incomplete: false };
      }
      const hasChartField =
        'series' in obj || 'dataset' in obj || 'xAxis' in obj || 'radar' in obj || 'graphic' in obj;
      if (!hasChartField) {
        return { ok: false, incomplete: Boolean(streaming) };
      }
      return { ok: true, option: obj };
    } catch {
      return { ok: false, incomplete: Boolean(streaming) };
    }
  }, [rawCode, streaming]);

  const themedOption = useMemo(() => {
    if (!parsed.ok) return null;
    return applyThemeDefaults(parsed.option, isDark);
  }, [parsed, isDark]);

  if (!parsed.ok) {
    if (parsed.incomplete) {
      return (
        <div className="rich-chart-card rich-chart-loading">
          <div className="rich-chart-header">
            <span className="rich-chart-title"><BarChart3 size={15} /> ECharts 图表生成中…</span>
          </div>
          <pre className="rich-chart-pre"><code>{rawCode}</code></pre>
        </div>
      );
    }
    return (
      <pre>
        <code className="language-echarts">{rawCode}</code>
      </pre>
    );
  }

  const titleText =
    (!Array.isArray(parsed.option.title) && parsed.option.title?.text) || '数据可视化图表';

  const fallbackPre = (
    <pre className="rich-chart-pre">
      <code>{rawCode}</code>
    </pre>
  );

  return (
    <div className="rich-chart-card">
      <div className="rich-chart-header">
        <span className="rich-chart-title">
          <BarChart3 size={15} aria-hidden="true" />
          <span>{titleText}</span>
        </span>
        <button
          type="button"
          className="rich-chart-toggle"
          onClick={() => setShowCode((v) => !v)}
        >
          {showCode ? <><BarChart3 size={14} /> 图表</> : <><Code2 size={14} /> JSON</>}
        </button>
      </div>
      {showCode ? (
        fallbackPre
      ) : (
        <ChartErrorBoundary resetKey={rawCode} fallback={fallbackPre}>
          <div className="rich-chart-canvas">
            <ReactECharts
              option={themedOption}
              notMerge
              lazyUpdate
              style={{ height: 320, width: '100%' }}
            />
          </div>
        </ChartErrorBoundary>
      )}
    </div>
  );
}

function RichMarkdown({ children, streaming = false }) {
  const components = useMemo(
    () => ({
      pre({ children: preChildren }) {
        const child = React.Children.toArray(preChildren)[0];
        if (React.isValidElement(child)) {
          const className = child.props?.className || '';
          if (/\blanguage-echarts\b/i.test(className)) {
            const rawCode = String(child.props?.children || '').replace(/\n$/, '');
            return <EChartsCodeBlock rawCode={rawCode} streaming={streaming} />;
          }
        }
        return <pre>{preChildren}</pre>;
      },
    }),
    [streaming]
  );

  return (
    <Markdown remarkPlugins={[remarkGfm]} components={components}>
      {children || ''}
    </Markdown>
  );
}

export default RichMarkdown;
