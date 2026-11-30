import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, ChevronLeft, ChevronRight, Pencil, Trash2, BarChart3, Download, Search } from 'lucide-react';
import api from '../api';
import { Button, Notice, PageState, ConfirmDialog, Modal } from './ui';

const today = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-'); };
const money = n => Number(n).toLocaleString('zh-CN', {minimumFractionDigits:2, maximumFractionDigits:2});
const shiftMonth = (m, delta) => { const [y,n] = m.split('-').map(Number); const d = new Date(y,n-1+delta,1); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'); };

function expenseError(err, action) {
  const status = err?.response?.status;
  if (status === 401 || status === 403) return '登录已失效或权限不足，请重新登录（HTTP '+status+'）。';
  if (status === 404 || status === 405) return '记账接口尚未部署或路由不匹配（HTTP '+status+'）。';
  if (status === 422 || status === 400) return '请求参数不符合要求（HTTP '+status+'）。';
  if (status >= 500) return '服务端异常，请检查后端日志和数据库（HTTP '+status+'）。';
  if (status) return action+'失败（HTTP '+status+'）。';
  return action+'失败：无法连接服务器，请检查网络。';
}

export default function Expenses() {
  const [month,setMonth] = useState(() => today().slice(0,7));
  const [amount,setAmount] = useState('');
  const [subject,setSubject] = useState('');
  const [date,setDate] = useState('');
  const [showDate,setShowDate] = useState(false);
  const [editing,setEditing] = useState(null);
  const [data,setData] = useState({items:[],total:'0'});
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const lock = useRef(false);
  const [error,setError] = useState('');
  const [loadError,setLoadError] = useState('');
  const [notice,setNotice] = useState('');
  const [revision,setRevision] = useState(0);
  const [removing,setRemoving] = useState(null);
  const amountRef = useRef(null);
  const subjectRef = useRef(null);
  const [overview,setOverview] = useState(null);
  const [query,setQuery] = useState('');
  const [undo,setUndo] = useState(null);
  const [stats,setStats] = useState(false);
  const [trend,setTrend] = useState(null);
  const [statsError,setStatsError] = useState('');
  const [statsRetry,setStatsRetry] = useState(0);
  const [day,setDay] = useState(today);
  const [budgetMonth,setBudgetMonth] = useState(null);
  const [budgetAmount,setBudgetAmount] = useState('');
  const [budgetError,setBudgetError] = useState('');
  const [budgetBusy,setBudgetBusy] = useState(false);
  const budgetValid = /^\d{1,10}(\.\d{1,2})?$/.test(budgetAmount.trim());
  const openBudget = () => {setBudgetMonth(month);setBudgetAmount(data.opening_amount ?? '');setBudgetError('');};
  const saveBudget = async e => {
    e.preventDefault();
    if(lock.current || !budgetValid || !budgetMonth)return;
    lock.current=true;setBudgetBusy(true);setBudgetError('');
    try {
      await api.put('/expenses/budget',{opening_amount:budgetAmount.trim()},{params:{month:budgetMonth}});
      setBudgetMonth(null);setLoading(true);setRevision(v=>v+1);
    } catch(err) {setBudgetError(expenseError(err,'月初金额保存'));}
    finally {lock.current=false;setBudgetBusy(false);}
  };
  useEffect(() => {
    const update = () => setDay(today());
    window.addEventListener('focus',update);
    document.addEventListener('visibilitychange',update);
    const timer = setInterval(update,60000);
    return () => {window.removeEventListener('focus',update);document.removeEventListener('visibilitychange',update);clearInterval(timer);};
  },[]);
  const token = localStorage.getItem('token');
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    setLoading(true); setLoadError('');
    api.get('/expenses',{params:{month},signal:controller.signal}).then(r=>{ if (!controller.signal.aborted) setData(r.data); }).catch(err=>{if(!controller.signal.aborted)setLoadError(expenseError(err,'账单加载'));}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[month,revision,token]);
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    setOverview(null);
    api.get('/expenses/overview',{params:{day},signal:controller.signal}).then(r=>{if(!controller.signal.aborted)setOverview(r.data);}).catch(()=>{});
    return ()=>controller.abort();
  },[token,day,revision]);
  useEffect(() => {
    if(!stats||!token)return;
    const controller=new AbortController();
    setTrend(null);setStatsError('');
    api.get('/expenses/trend',{params:{month},signal:controller.signal}).then(r=>{if(!controller.signal.aborted)setTrend(r.data.items);}).catch(()=>{if(!controller.signal.aborted)setStatsError('统计加载失败');});
    return ()=>controller.abort();
  },[stats,month,revision,statsRetry,token]);
  const visible = data.items.filter(row=>row.subject.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const cents = n => Math.round(Number(n)*100);
  const filteredTotal = visible.reduce((sum,row)=>sum+cents(row.amount),0)/100;
  const valid = /^\d{1,10}(\.\d{1,2})?$/.test(amount.trim()) && Number(amount)>0 && !!subject.trim();
  const reset = () => {setAmount('');setSubject('');setDate('');setShowDate(false);setEditing(null);};
  const save = async e => {
    e.preventDefault(); if(lock.current || !valid)return;
    lock.current=true;setBusy(true);setError('');setNotice('');
    const spent_on=date||today();
    try {
      const payload={amount:amount.trim(),subject:subject.trim(),spent_on};
      if(editing) await api.put('/expenses/'+editing,payload); else await api.post('/expenses',payload);
      reset();setQuery('');setMonth(spent_on.slice(0,7));setLoading(true);setRevision(v=>v+1);setNotice(editing?'已更新':'已记一笔');
    } catch(err) {setError(expenseError(err,'保存'));}
    finally {lock.current=false;setBusy(false);}
  };
  const edit = row => {setEditing(row.id);setAmount(row.amount);setSubject(row.subject);setDate(row.spent_on);setShowDate(row.spent_on!==today());setNotice('');setError('');window.scrollTo({top:0});amountRef.current?.focus();};
  const remove = async () => {
    if(lock.current||!removing)return;
    lock.current=true;setBusy(true);setError('');
    try {await api.delete('/expenses/'+removing.id);if(editing===removing.id)reset();setUndo(removing);setRemoving(null);setRevision(v=>v+1);setNotice('');}
    catch {setError('删除失败，请重试。');}
    finally {lock.current=false;setBusy(false);}
  };
  const restore = async () => {
    if(lock.current||!undo)return;
    lock.current=true;setBusy(true);setError('');
    try {
      await api.post('/expenses',{amount:undo.amount,subject:undo.subject,spent_on:undo.spent_on});
      setMonth(undo.spent_on.slice(0,7));setLoading(true);setQuery('');setUndo(null);setRevision(v=>v+1);setNotice('已撤销删除');
    } catch(err) {setError(expenseError(err,'恢复'));}
    finally {lock.current=false;setBusy(false);}
  };
  const exportCsv = () => {
    const quote = value => '"' + String(value).replace(/^[\s]*[=+\-@\t\r\n]/, m=>"'"+m).replace(/"/g,'""') + '"';
    const csv = ['日期,消费对象,金额（元）', ...data.items.map(row=>[quote(row.spent_on),quote(row.subject),quote(row.amount)].join(','))].join('\r\n');
    const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8;'}));
    const a=document.createElement('a');a.href=url;a.download='MyBlog-'+month+'.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  if(!token)return <PageState title="登录后开始记账"><Link className="btn" to="/login">登录</Link></PageState>;
  return <section className="expense-page">
    <header className="expense-heading"><h1>记账</h1><button type="button" className="expense-icon" aria-label="消费统计" onClick={()=>setStats(true)}><BarChart3 size={22}/></button></header>
    <div className="expense-at-a-glance"><div><span>今日支出</span><strong>{overview?'¥'+money(overview.today_total):'—'}</strong></div><div><span>{month===day.slice(0,7)?'本月支出':'当月支出'}</span><strong>{loading||loadError?'—':'¥'+money(data.total)}</strong></div></div>
    <div className="expense-entry" aria-label="月度资金">
      <div className="expense-summary"><h2>{month} · 剩余金额</h2><button type="button" className="expense-icon" aria-label="设置月初总金额" disabled={loading||!!loadError||busy||budgetBusy} onClick={openBudget}><Pencil size={18}/></button></div>
      <div style={{fontSize:'1.8rem',fontWeight:700,color:!loading&&!loadError&&Number(data.remaining)<0?'#dc2626':undefined}}>{loading||loadError||data.remaining==null?'—':'¥'+money(data.remaining)}</div>
      <div className="expense-at-a-glance"><div><span>月初总金额</span><strong>{loading||loadError?'—':data.opening_amount==null?'未设置':'¥'+money(data.opening_amount)}</strong></div><div><span>当月支出</span><strong>{loading||loadError?'—':'¥'+money(data.total)}</strong></div></div>
      {!loading&&!loadError&&data.opening_amount!=null&&<><progress aria-label="月度资金使用进度" max={Math.max(Number(data.opening_amount),1)} value={Math.min(Number(data.total),Math.max(Number(data.opening_amount),1))} style={{width:'100%'}}/><span>{Number(data.remaining)<0?'已超支 ¥'+money(-Number(data.remaining)):Number(data.opening_amount)>0?'已使用 '+(Number(data.total)/Number(data.opening_amount)*100).toFixed(1)+'%':'月初金额为零'}</span></>}
    </div>
    <Modal open={!!budgetMonth} onClose={()=>{if(!budgetBusy)setBudgetMonth(null);}} title="设置月初总金额">
      <form className="expense-entry" onSubmit={saveBudget}>
        <label htmlFor="opening-amount">{budgetMonth} · 月初总金额（元）</label>
        <input id="opening-amount" inputMode="decimal" value={budgetAmount} onChange={e=>setBudgetAmount(e.target.value)} placeholder="0.00" maxLength={13} disabled={budgetBusy}/>
        {budgetError&&<Notice>{budgetError}</Notice>}
        <Button type="submit" busy={budgetBusy} disabled={!budgetValid}>保存</Button>
      </form>
    </Modal>
    <form className="expense-entry" onSubmit={save}>
      <label htmlFor="expense-amount">金额（元）</label>
      <div className="expense-amount"><span>¥</span><input id="expense-amount" ref={amountRef} inputMode="decimal" enterKeyHint="next" onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();subjectRef.current?.focus();}}} value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0.00" maxLength={13} disabled={busy}/></div>
      <label htmlFor="expense-subject">消费对象</label>
      <input ref={subjectRef} enterKeyHint="done" id="expense-subject" value={subject} onChange={e=>setSubject(e.target.value)} placeholder="例如：早餐、超市、地铁" maxLength={120} disabled={busy}/>
      {!!overview?.subjects?.length && <div className="expense-suggestions" aria-label="最近消费对象">{overview.subjects.filter(x=>!subject.trim()||x.toLocaleLowerCase().includes(subject.trim().toLocaleLowerCase())).map(x=><button key={x} type="button" disabled={busy} onClick={()=>setSubject(x)} aria-pressed={subject===x}>{x}</button>)}</div>}
      <div className="expense-date"><button type="button" className="secondary-button" disabled={busy} onClick={()=>setShowDate(v=>!v)} aria-expanded={showDate}><Calendar size={16}/>{!date||date===today()?'今天':date}</button>{showDate&&<input type="date" aria-label="消费日期" value={date||today()} onChange={e=>setDate(e.target.value)} disabled={busy}/>}</div>
      {error&&!removing&&<Notice>{error}{error.includes('重新登录')&&<Link className="notice-link" to="/login">重新登录</Link>}</Notice>}
      <Button type="submit" busy={busy} disabled={!valid}>{editing?'保存修改':'记一笔'}</Button>
      {editing&&<Button variant="secondary" disabled={busy} onClick={reset}>取消修改</Button>}
      {notice&&<Notice kind="success" onDismiss={()=>setNotice('')}>{notice}{!editing&&!undo&&<button type="button" className="expense-inline" disabled={busy} onClick={()=>{setNotice('');amountRef.current?.focus();}}>继续记账</button>}</Notice>}
    </form>
    {undo&&<div className="expense-undo" role="status"><span>已删除 {undo.subject} · ¥{money(undo.amount)}</span><button type="button" disabled={busy} onClick={restore}>撤销</button><button type="button" disabled={busy} onClick={()=>setUndo(null)} aria-label="关闭撤销提示">×</button></div>}
    <div className="expense-summary"><h2>消费记录</h2><div className="expense-month"><button type="button" aria-label="上个月" disabled={busy} onClick={()=>{setQuery('');setLoading(true);setMonth(m=>shiftMonth(m,-1));}}><ChevronLeft size={20}/></button><span>{month}</span><button type="button" aria-label="下个月" disabled={busy||month>=day.slice(0,7)} onClick={()=>{setQuery('');setLoading(true);setMonth(m=>shiftMonth(m,1));}}><ChevronRight size={20}/></button></div></div>
    <div className="expense-search"><Search size={18}/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="搜索本月消费对象" aria-label="搜索本月消费对象"/><button type="button" className="expense-icon" onClick={exportCsv} disabled={loading||!!loadError||!data.items.length} aria-label="导出整月 CSV"><Download size={19}/></button></div>
    {query.trim()&&!loading&&!loadError&&<p className="expense-filter-total">匹配 {visible.length} 笔 · ¥{money(filteredTotal)}</p>}
    {loading?<PageState kind="loading" title="加载账单…"/>:loadError?<PageState kind="error" title={loadError}><Button onClick={()=>setRevision(v=>v+1)}>重试</Button>{loadError.includes('重新登录')&&<Link className="btn" to="/login">重新登录</Link>}</PageState>:visible.length===0?<PageState title={query.trim()?'没有匹配的记录':'这个月还没有记录'} description={query.trim()?'试试其他关键词。':'从上方记下第一笔消费。'}/>:<div className="expense-records">{visible.map((row,i)=><React.Fragment key={row.id}>{(i===0||visible[i-1].spent_on!==row.spent_on)&&<h3>{row.spent_on===day?'今天':row.spent_on}</h3>}<div className="expense-row"><span>{row.subject}</span><strong>¥{money(row.amount)}</strong><button type="button" aria-label={'编辑 '+row.subject} disabled={busy} onClick={()=>edit(row)}><Pencil size={16}/></button><button type="button" aria-label={'删除 '+row.subject} disabled={busy} onClick={()=>{setError('');setRemoving(row);}}><Trash2 size={16}/></button></div></React.Fragment>)}</div>}
    <Modal open={stats} onClose={()=>setStats(false)} title="消费趋势">
      <p className="expense-filter-total">截至 {month} 的最近六个月</p>
      {statsError?<Notice>{statsError}<button type="button" className="expense-inline" onClick={()=>setStatsRetry(v=>v+1)}>重试</button></Notice>:!trend?<PageState kind="loading" title="加载统计…"/>:<div className="expense-trend">{trend.map(row=><div key={row.month} className="expense-trend-row"><span>{row.month}</span><div className="expense-trend-track"><div style={{width:(Number(row.total)/Math.max(1,...trend.map(x=>Number(x.total)))*100)+'%'}}/></div><strong>¥{money(row.total)}</strong></div>)}</div>}
    </Modal>
    <ConfirmDialog open={!!removing} onClose={()=>{setRemoving(null);setError('');}} onConfirm={remove} busy={busy} title="删除这笔消费？" description={removing?.subject} confirmLabel="删除" error={error}/>
  </section>;
}
