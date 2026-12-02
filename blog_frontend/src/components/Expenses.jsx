import React, { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { BarChart3, ChevronLeft, ChevronRight, Download, Plus, Search, Trash2, X } from 'lucide-react';
import api from '../api';
import { Button, Modal, Notice, PageState } from './ui';

const today = () => {
  const day = new Date();
  return [day.getFullYear(), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0')].join('-');
};

const money = amount => '¥' + Number(amount).toLocaleString('zh-CN', {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
});

const shiftMonth = (month, offset) => {
  const [year, number] = month.split('-').map(Number);
  const day = new Date(year, number - 1 + offset, 1);
  return day.getFullYear() + '-' + String(day.getMonth() + 1).padStart(2, '0');
};

const monthCache = new Map();
const categoryOf = subject => {
  if (/早餐|午饭|晚饭|午餐|晚餐|咖啡|奶茶|外卖|餐饮/.test(subject)) return '餐饮';
  if (/超市|购物|日用品/.test(subject)) return '购物';
  if (/公交|地铁|打车|充电|交通/.test(subject)) return '交通';
  if (/会员|服务器|域名|codex|claude|gpt|cursor|minimax|订阅/i.test(subject)) return '订阅与技术';
  return '其他';
};
const validMoney = amount => /^\d{1,10}(\.\d{1,2})?$/.test(amount.trim());

function expenseError(err, action) {
  const status = err?.response?.status;
  if (status === 403) return err.response.data?.detail || '请求被拒绝。';
  if (status === 404 || status === 405) return '记账接口尚未部署或路由不匹配（HTTP ' + status + '）。';
  if (status === 422 || status === 400) return '请求参数不符合要求（HTTP ' + status + '）。';
  if (status >= 500) return '服务端异常，请检查后端日志和数据库（HTTP ' + status + '）。';
  if (status) return action + '失败（HTTP ' + status + '）。';
  return action + '失败：无法连接服务器，请检查网络。';
}

export default function Expenses() {
  const [day, setDay] = useState(today);
  const currentMonth = day.slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const [data, setData] = useState(() => { const cached = monthCache.get(currentMonth); return cached ? {...cached, month: currentMonth, revision: -1} : null; });
  const [loadError, setLoadError] = useState('');
  const [revision, setRevision] = useState(0);
  const [overview, setOverview] = useState(null);
  const [panel, setPanel] = useState(null);
  const [editing, setEditing] = useState(null);
  const [amount, setAmount] = useState('');
  const [subject, setSubject] = useState('');
  const [date, setDate] = useState('');
  const [budgetAmount, setBudgetAmount] = useState('');
  const [budgetLoading, setBudgetLoading] = useState(false);
  const [rules, setRules] = useState([]);
  const [ruleMonths, setRuleMonths] = useState('');
  const [quickText, setQuickText] = useState('');
  const [quickRows, setQuickRows] = useState([]);
  async function loadRules() {
    try { const {data} = await api.get('/expenses/recurring'); setRules(data); }
    catch (err) { setPanelError(expenseError(err, '读取固定支出')); }
  }
  async function addRule(event) {
    event.preventDefault();
    if (lock.current || !validMoney(amount) || Number(amount) <= 0 || !subject.trim()) return;
    lock.current = true; setBusy(true); setPanelError('');
    try {
      await api.post('/expenses/recurring', {subject:subject.trim(),amount,starts_on:date || day,months:ruleMonths ? Number(ruleMonths) : null});
      setAmount(''); setSubject(''); await loadRules();
      setNotice('规则已保存，下次记账时自动生成本月支出');
    } catch(err) { setPanelError(expenseError(err,'保存规则')); }
    finally { lock.current=false; setBusy(false); }
  }
  async function removeRule(id) {
    if (lock.current || !window.confirm('停止此规则？已生成的账单将保留。')) return;
    lock.current=true;setBusy(true);setPanelError('');
    try { await api.delete('/expenses/recurring/'+id); await loadRules(); }
    catch(err) {setPanelError(expenseError(err,'停止规则'));}
    finally {lock.current=false;setBusy(false);}
  }
  function previewQuick() {
    const parts = quickText.split(/[，,；;\n]+/).map(x=>x.trim()).filter(Boolean);
    const rows = parts.map(part => {
      const match = part.match(/^(.+?)\s*[：:]?\s*(\d{1,10}(?:\.\d{1,2})?)\s*元?$/);
      return match && match[1].trim() && Number(match[2])>0 ? {subject:match[1].trim(),amount:match[2],spent_on:day} : null;
    });
    if (!rows.length || rows.length>30 || rows.some(x=>!x || x.subject.length>120)) {
      setQuickRows([]);setPanelError('请输入消费对象和金额，例如：早餐12，超市20（最多30笔）');return;
    }
    setPanelError('');setQuickRows(rows);
  }
  async function saveQuick() {
    if (lock.current || !quickRows.length) return;
    lock.current=true;setBusy(true);setPanelError('');
    try {await api.post('/expenses/batch',quickRows);changeMonth(day.slice(0,7));refresh();setPanel(null);setNotice('已记录 '+quickRows.length+' 笔');}
    catch(err){setPanelError(expenseError(err,'批量记账'));}
    finally{lock.current=false;setBusy(false);}
  }
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [panelError, setPanelError] = useState('');
  const [notice, setNotice] = useState('');
  const [undo, setUndo] = useState(null);
  const [restoreError, setRestoreError] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [trend, setTrend] = useState(null);
  const [statsError, setStatsError] = useState('');
  const [statsRetry, setStatsRetry] = useState(0);
  const subjectRef = useRef(null);
  const searchRef = useRef(null);
  const searchButtonRef = useRef(null);
  const deleteButtonRef = useRef(null);
  const cancelDeleteRef = useRef(null);
  const dialogOpen = panel !== null;

  useEffect(() => {
    const update = () => setDay(today());
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    const timer = setInterval(update, 60000);
    return () => {
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const viewport = window.visualViewport;
    const dialog = document.getElementById('expense-dialog');
    if (!dialogOpen || !viewport || !dialog) return;
    const alignSheet = () => {
      const bottom = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      dialog.style.setProperty('--expense-visible-bottom', bottom + 'px');
    };
    alignSheet();
    viewport.addEventListener('resize', alignSheet);
    viewport.addEventListener('scroll', alignSheet);
    return () => {
      viewport.removeEventListener('resize', alignSheet);
      viewport.removeEventListener('scroll', alignSheet);
      dialog.style.removeProperty('--expense-visible-bottom');
    };
  }, [dialogOpen]);

  useEffect(() => {
    const controller = new AbortController();
    setLoadError('');
    api.get('/expenses', { params: { month }, signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) {
          monthCache.set(month, data);
          if (monthCache.size > 12) monthCache.delete(monthCache.keys().next().value);
          setData({ ...data, month, revision });
        }
      })
      .catch(err => {
        if (!controller.signal.aborted) setLoadError(expenseError(err, '账单加载'));
      });
    return () => controller.abort();
  }, [month, revision]);

  useEffect(() => {
    const controller = new AbortController();
    api.get('/expenses/overview', { params: { day }, signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setOverview({ ...data, day });
      })
      .catch(() => {
        if (!controller.signal.aborted) setOverview(null);
      });
    return () => controller.abort();
  }, [day, revision]);

  const statsOpen = panel === 'stats';
  useEffect(() => {
    if (!statsOpen) return;
    const controller = new AbortController();
    api.get('/expenses/trend', { params: { month }, signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) setTrend(data.items);
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatsError('统计加载失败');
      });
    return () => controller.abort();
  }, [statsOpen, month, statsRetry]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 3500);
    return () => clearTimeout(timer);
  }, [notice, revision]);

  const monthData = data?.month === month ? data : null;
  const ready = monthData?.revision === revision && !loadError;
  const records = monthData?.items ?? [];
  const keyword = query.trim().toLocaleLowerCase();
  const visible = keyword ? records.filter(row => row.subject.toLocaleLowerCase().includes(keyword)) : records;
  const filteredTotal = keyword ? visible.reduce((sum, row) => sum + Math.round(Number(row.amount) * 100), 0) / 100 : 0;
  const openingAmount = monthData?.opening_amount;
  const remaining = monthData?.remaining;
  const daysLeft = new Date(Number(day.slice(0,4)), Number(day.slice(5,7)), 0).getDate() - Number(day.slice(8,10)) + 1;
  const categories = Object.entries(records.reduce((acc, row) => {
    const key = categoryOf(row.subject);
    acc[key] = (acc[key] || 0) + Math.round(Number(row.amount) * 100);
    return acc;
  }, {})).sort((a,b) => b[1]-a[1]);
  const overBudget = Number(remaining) < 0;
  const safeBudget = Math.max(Number(openingAmount), 1);
  const suggestions = (overview?.subjects ?? []).filter(item =>
    !subject.trim() || item.toLocaleLowerCase().includes(subject.trim().toLocaleLowerCase()));
  const valid = validMoney(amount) && Number(amount) > 0 && !!subject.trim();

  function refresh() {
    setLoadError('');
    monthCache.clear();
    setRevision(value => value + 1);
  }

  function changeMonth(nextMonth) {
    setLoadError('');
    setQuery('');
    const cached = monthCache.get(nextMonth);
    setData(cached ? {...cached, month: nextMonth, revision: -1} : null);
    setMonth(nextMonth);
  }

  function openEntry(row = null) {
    setEditing(row);
    setAmount(row?.amount ?? '');
    setSubject(row?.subject ?? '');
    setDate(row?.spent_on ?? '');
    setPanelError('');
    setPanel('entry');
  }

  function requestDelete() {
    flushSync(() => {
      setPanelError('');
      setPanel('delete');
    });
    cancelDeleteRef.current?.focus();
  }

  function closePanel() {
    if (lock.current || budgetLoading) return;
    if (panel === 'delete') {
      flushSync(() => {
        setPanelError('');
        setPanel('entry');
      });
      deleteButtonRef.current?.focus();
      return;
    }
    setPanel(null);
  }

  async function save(event) {
    event.preventDefault();
    if (lock.current || !valid) return;
    lock.current = true;
    setBusy(true);
    setPanelError('');
    const spent_on = date || today();
    try {
      const payload = { amount: amount.trim(), subject: subject.trim(), spent_on };
      if (editing) await api.put('/expenses/' + editing.id, payload);
      else await api.post('/expenses', payload);
      const savedMonth = spent_on.slice(0, 7);
      if (savedMonth !== month) changeMonth(savedMonth);
      else if (!editing) setQuery('');
      setPanel(null);
      refresh();
      setNotice(editing ? '已更新' : '已记一笔');
    } catch (err) {
      setPanelError(expenseError(err, '保存'));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function saveBudget(event) {
    event.preventDefault();
    if (lock.current || budgetLoading || !validMoney(budgetAmount)) return;
    lock.current = true;
    setBusy(true);
    setPanelError('');
    try {
      await api.put('/expenses/budget', { opening_amount: budgetAmount.trim() }, { params: { month } });
      setPanel(null);
      refresh();
      setNotice('月初金额已更新');
    } catch (err) {
      setPanelError(expenseError(err, '月初金额保存'));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function remove() {
    if (lock.current || !editing) return;
    lock.current = true;
    setBusy(true);
    setPanelError('');
    try {
      await api.delete('/expenses/' + editing.id);
      setUndo(editing);
      setRestoreError('');
      setNotice('');
      setPanel(null);
      refresh();
    } catch {
      setPanelError('删除失败，请重试。');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function restore() {
    if (lock.current || !undo) return;
    lock.current = true;
    setBusy(true);
    setRestoreError('');
    try {
      await api.post('/expenses', { amount: undo.amount, subject: undo.subject, spent_on: undo.spent_on });
      changeMonth(undo.spent_on.slice(0, 7));
      setUndo(null);
      refresh();
      setNotice('已撤销删除');
    } catch (err) {
      setRestoreError(expenseError(err, '恢复'));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function toggleSearch() {
    if (searchOpen) {
      setSearchOpen(false);
      setQuery('');
      searchButtonRef.current?.focus();
    } else {
      flushSync(() => setSearchOpen(true));
      searchRef.current?.focus();
    }
  }

  function exportCsv() {
    const quote = value => '"' + String(value).replace(/^[\s]*[=+\-@\t\r\n]/, match => "'" + match).replace(/"/g, '""') + '"';
    const rows = records.map(row => [quote(row.spent_on), quote(row.subject), quote(row.amount)].join(','));
    const csv = ['日期,消费对象,金额（元）', ...rows].join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'MyBlog-' + month + '.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const panelTitle = {
    entry: editing ? '编辑消费' : '记一笔',
    budget: '月初金额',
    stats: '消费趋势',
    delete: '删除这笔消费？',
    recurring: '固定支出与分摊', quick: '快捷记账',
  }[panel];
  const trendMax = trend ? Math.max(1, ...trend.map(row => Number(row.total))) : 1;

  return <section className={'expense-page' + (undo ? ' expense-page-undo' : '')}>
    <header className="expense-heading">
      <h1>记账</h1>
      <Button variant="secondary" className="expense-text-button" aria-haspopup="dialog" onClick={() => {
        setTrend(null);
        setStatsError('');
        setPanel('stats');
      }}><BarChart3 size={17} aria-hidden="true"/>趋势</Button>
      <Button variant="secondary" onClick={()=>{setPanelError('');setRules([]);setAmount('');setSubject('');setDate(day);setRuleMonths('');setPanel('recurring');loadRules();}}>固定支出</Button>
    </header>

    <section className="expense-overview" aria-label="收支概览">
      <div className="expense-overview-header">
        <div className="expense-month">
          <button type="button" className="ui-icon-button" aria-label="上个月" disabled={busy} onClick={() => changeMonth(shiftMonth(month, -1))}><ChevronLeft size={19} aria-hidden="true"/></button>
          <span aria-live="polite">{month}</span>
          <button type="button" className="ui-icon-button" aria-label="下个月" disabled={busy || month >= currentMonth} onClick={() => changeMonth(shiftMonth(month, 1))}><ChevronRight size={19} aria-hidden="true"/></button>
        </div>
        <Button variant="secondary" className="expense-text-button" aria-haspopup="dialog" disabled={!ready || busy} onClick={() => {
          setBudgetAmount(openingAmount ?? '');
          setPanelError('');
          setPanel('budget');
        }}>月初金额</Button>
      </div>
      <dl className="expense-metrics">
        {month === currentMonth && <div>
          <dt>今日支出</dt>
          <dd>{overview?.day === day ? money(overview.today_total) : '—'}</dd>
        </div>}
        <div>
          <dt>当月支出</dt>
          <dd>{monthData && !loadError ? money(monthData.total) : '—'}</dd>
        </div>
        <div>
          <dt>剩余金额</dt>
          <dd className={overBudget && !loadError ? 'expense-over-budget' : undefined}>{remaining != null && !loadError ? money(remaining) : '—'}</dd>
        </div>
      </dl>
      {month === currentMonth && remaining != null && !loadError && <p className="expense-filter-total">日均可用 {money(Math.max(0, Number(remaining)) / daysLeft)} · 剩余 {daysLeft} 天（含今天）</p>}
    </section>

    <section aria-labelledby="expense-records-heading">
      <div className="expense-records-header">
        <h2 id="expense-records-heading">消费记录</h2>
        <div className="expense-records-actions">
          <button ref={searchButtonRef} type="button" className="ui-icon-button" aria-label={searchOpen ? '关闭搜索' : '搜索记录'} aria-expanded={searchOpen} onClick={toggleSearch}>
            {searchOpen ? <X size={20} aria-hidden="true"/> : <Search size={20} aria-hidden="true"/>}
          </button>
          <button type="button" className="ui-icon-button" aria-label="导出整月 CSV" onClick={exportCsv} disabled={!ready || !records.length}>
            <Download size={19} aria-hidden="true"/>
          </button>
        </div>
      </div>
      {searchOpen && <input type="search" ref={searchRef} className="expense-search" value={query} onChange={event => setQuery(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.preventDefault();
            toggleSearch();
          }
        }} placeholder="搜索消费对象" aria-label="搜索消费对象"/>}
      {keyword && monthData && !loadError && <p className="expense-filter-total" role="status">匹配 {visible.length} 笔 · {money(filteredTotal)}</p>}
      {loadError ? <PageState kind="error" title={loadError}><Button onClick={refresh}>重试</Button></PageState>
        : !monthData ? <PageState kind="loading" title="加载账单…"/>
        : !visible.length ? <PageState title={keyword ? '没有匹配的记录' : '这个月还没有记录'}/>
        : <div className="expense-records">{visible.map((row, index) => <React.Fragment key={row.id}>
          {(index === 0 || visible[index - 1].spent_on !== row.spent_on) && <h3>{row.spent_on === day ? '今天' : row.spent_on}</h3>}
          <button type="button" className="expense-row" aria-haspopup="dialog" disabled={busy} onClick={() => openEntry(row)}>
            <span>{row.subject}</span><strong>{money(row.amount)}</strong><ChevronRight size={16} aria-hidden="true"/>
          </button>
        </React.Fragment>)}</div>}
    </section>

    <div className="expense-dock">
      <div className="expense-dock-inner">
        {undo && <div className="expense-undo">
          <span role="status" className="expense-undo-label">已删除 {undo.subject} · {money(undo.amount)}</span>
          <button type="button" className="expense-undo-action" disabled={busy} onClick={restore}>撤销</button>
          <button type="button" className="ui-icon-button" disabled={busy} onClick={() => {
            setUndo(null);
            setRestoreError('');
          }} aria-label="关闭撤销提示"><X size={16} aria-hidden="true"/></button>
        </div>}
        {restoreError && <Notice onDismiss={() => setRestoreError('')}>{restoreError}</Notice>}
        {notice && <Notice kind="success" onDismiss={() => setNotice('')}>{notice}</Notice>}
        <Button className="expense-add" aria-haspopup="dialog" disabled={busy} onClick={() => openEntry()}>
          <Plus size={20} aria-hidden="true"/>记一笔
        </Button>
      </div>
    </div>

    <Modal id="expense-dialog" open={dialogOpen} onClose={closePanel} title={panelTitle} busy={busy}>
      {panel === 'quick' && <div className="expense-entry">
        <label htmlFor="expense-quick">输入消费对象和金额</label>
        <textarea id="expense-quick" value={quickText} disabled={busy} onChange={e=>{setQuickText(e.target.value);setQuickRows([]);}} placeholder="早餐12，超市20"/>
        <Button variant="secondary" disabled={busy} onClick={previewQuick}>预览</Button>
        {quickRows.map((row,i)=><p key={i}>{row.subject} · {money(row.amount)}</p>)}
        {panelError && <Notice>{panelError}</Notice>}
        <Button busy={busy} disabled={!quickRows.length} onClick={saveQuick}>确认记账</Button>
      </div>}
      {panel === 'recurring' && <div className="expense-entry">
        {rules.map(rule=><div key={rule.id}><p>{rule.subject} · {money(rule.amount)} · {rule.months ? '分 '+rule.months+' 个月' : '每月'} · {rule.starts_on.slice(0,7)} 起</p><Button variant="secondary" disabled={busy} onClick={()=>removeRule(rule.id)}>停止规则</Button></div>)}
        <form className="expense-entry" onSubmit={addRule}>
          <label>消费对象<input value={subject} maxLength={120} disabled={busy} onChange={e=>setSubject(e.target.value)}/></label>
          <label>金额（分摊时填总金额）<input inputMode="decimal" value={amount} disabled={busy} onChange={e=>setAmount(e.target.value)}/></label>
          <label>开始月份<input type="month" value={(date||day).slice(0,7)} disabled={busy} onChange={e=>setDate(e.target.value ? e.target.value+'-01' : day)}/></label>
          <label>类型<select value={ruleMonths} disabled={busy} onChange={e=>setRuleMonths(e.target.value)}><option value="">每月固定支出</option><option value="12">年付分摊（12个月）</option></select></label>
          <p>本月首次新增消费时生成当月固定支出，不重复生成。</p>
          {panelError && <Notice>{panelError}</Notice>}
          <Button type="submit" busy={busy} disabled={!subject.trim() || !validMoney(amount) || Number(amount)<=0}>保存规则</Button>
        </form>
      </div>}
      {panel === 'entry' && <form className="expense-entry expense-entry-transaction" onSubmit={save}>
        {!editing && <Button type="button" variant="secondary" disabled={busy} onClick={()=>{setQuickText('');setQuickRows([]);setPanelError('');setPanel('quick');}}>文字快捷记账</Button>}
        <div className="expense-field">
          <label htmlFor="expense-amount">金额</label>
          <div className="expense-amount">
            <span aria-hidden="true">¥</span>
            <input id="expense-amount" aria-label="金额（元）" inputMode="decimal" enterKeyHint="next" value={amount} onChange={event => setAmount(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  subjectRef.current?.focus();
                }
              }} placeholder="0.00" maxLength={13} disabled={busy}/>
          </div>
        </div>
        <div className="expense-field">
          <label htmlFor="expense-subject">消费对象</label>
          <input ref={subjectRef} id="expense-subject" enterKeyHint="done" value={subject} onChange={event => setSubject(event.target.value)} maxLength={120} disabled={busy}/>
        </div>
        {!!suggestions.length && <div className="expense-suggestions" role="group" aria-label="最近消费对象">
          {suggestions.map(item => <button key={item} type="button" disabled={busy} onClick={() => setSubject(item)} aria-pressed={subject === item}>{item}</button>)}
        </div>}
        <div className="expense-date">
          <label htmlFor="expense-date">日期</label>
          <input id="expense-date" type="date" value={date || day} onChange={event => setDate(event.target.value)} disabled={busy}/>
        </div>
        {panelError && <Notice>{panelError}</Notice>}
        <div className="expense-entry-actions">
          {editing && <button type="button" ref={deleteButtonRef} className="ui-button ui-button-secondary expense-delete" disabled={busy} onClick={requestDelete}>
            <Trash2 size={16} aria-hidden="true"/>删除
          </button>}
          <Button type="submit" busy={busy} disabled={!valid}>{editing ? '保存修改' : '保存'}</Button>
        </div>
      </form>}
      {panel === 'delete' && <div className="expense-delete-panel">
        <p>{editing.subject} · {money(editing.amount)}</p>
        {panelError && <Notice>{panelError}</Notice>}
        <div className="expense-entry-actions">
          <button type="button" ref={cancelDeleteRef} className="ui-button ui-button-secondary" disabled={busy} onClick={closePanel}>取消</button>
          <Button variant="danger" busy={busy} onClick={remove}>删除</Button>
        </div>
      </div>}
      {panel === 'budget' && <form className="expense-entry" onSubmit={saveBudget}>
        {openingAmount != null && <div className="expense-budget-progress">
          <p>{overBudget ? '已超支 ' + money(-Number(remaining)) : Number(openingAmount) > 0 ? '已使用 ' + (Number(monthData.total) / Number(openingAmount) * 100).toFixed(1) + '%' : '月初金额为零'}</p>
          <progress aria-label="月度资金使用进度" max={safeBudget} value={Math.min(Number(monthData.total), safeBudget)}/>
        </div>}
        <label htmlFor="opening-amount">{month} · 金额（元）</label>
        <input id="opening-amount" inputMode="decimal" value={budgetAmount} onChange={event => setBudgetAmount(event.target.value)} placeholder="0.00" maxLength={13} disabled={busy}/>
        <Button type="button" variant="secondary" disabled={busy || budgetLoading} onClick={async () => {
          setBudgetLoading(true); setPanelError('');
          try {
            const {data: previous} = await api.get('/expenses', {params: {month: shiftMonth(month, -1)}});
            if (previous.opening_amount == null) setPanelError('上个月未设置月初金额');
            else setBudgetAmount(previous.opening_amount);
          } catch (err) { setPanelError(expenseError(err, '读取上月金额')); }
          finally {setBudgetLoading(false);}
        }}>沿用上月金额</Button>
        {panelError && <Notice>{panelError}</Notice>}
        <div className="expense-entry-actions"><Button type="submit" busy={busy} disabled={budgetLoading || !validMoney(budgetAmount)}>保存</Button></div>
      </form>}
      {statsOpen && <>
        {monthData && !loadError && <section>
          <h3>当月消费结构</h3>
          <p className="expense-filter-total">{records.length} 笔 · 共 {money(monthData.total)}</p>
          {categories.map(([label, cents]) => <div className="expense-trend-row" key={label}>
            <span>{label}</span><div className="expense-trend-track"><div style={{width: (cents / Math.max(1, Number(monthData.total)*100) * 100) + '%'}}/></div><strong>{money(cents/100)}</strong>
          </div>)}
          {trend?.length >= 2 && <p className="expense-filter-total">较上月支出变化 {money(Number(monthData.total) - Number(trend[trend.length-2].total))}</p>}
        </section>}
        <p className="expense-filter-total">截至 {month} 的最近六个月</p>
        {statsError ? <Notice>{statsError}<button type="button" className="expense-inline" onClick={() => {
          setStatsError('');
          setStatsRetry(value => value + 1);
        }}>重试</button></Notice>
          : !trend ? <PageState kind="loading" title="加载统计…"/>
          : <div className="expense-trend">{trend.map(row => <div key={row.month} className="expense-trend-row">
            <span>{row.month}</span>
            <div className="expense-trend-track" aria-hidden="true"><div style={{ width: (Number(row.total) / trendMax * 100) + '%' }}/></div>
            <strong>{money(row.total)}</strong>
          </div>)}</div>}
      </>}
    </Modal>
  </section>;
}
