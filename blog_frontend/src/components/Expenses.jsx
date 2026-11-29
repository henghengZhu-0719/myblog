import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, ChevronLeft, ChevronRight, Pencil, Trash2 } from 'lucide-react';
import api from '../api';
import { Button, Notice, PageState, ConfirmDialog } from './ui';

const today = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-'); };
const money = n => Number(n).toLocaleString('zh-CN', {minimumFractionDigits:2, maximumFractionDigits:2});
const shiftMonth = (m, delta) => { const [y,n] = m.split('-').map(Number); const d = new Date(y,n-1+delta,1); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'); };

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
  const token = localStorage.getItem('token');
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    setLoading(true); setLoadError('');
    api.get('/expenses',{params:{month},signal:controller.signal}).then(r=>{ if (!controller.signal.aborted) setData(r.data); }).catch(()=>{if(!controller.signal.aborted)setLoadError('账单加载失败，请重试。');}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[month,revision,token]);
  const valid = /^\d{1,10}(\.\d{1,2})?$/.test(amount.trim()) && Number(amount)>0 && !!subject.trim();
  const reset = () => {setAmount('');setSubject('');setDate('');setShowDate(false);setEditing(null);};
  const save = async e => {
    e.preventDefault(); if(lock.current || !valid)return;
    lock.current=true;setBusy(true);setError('');setNotice('');
    const spent_on=date||today();
    try {
      const payload={amount:amount.trim(),subject:subject.trim(),spent_on};
      if(editing) await api.put('/expenses/'+editing,payload); else await api.post('/expenses',payload);
      reset();setMonth(spent_on.slice(0,7));setRevision(v=>v+1);setNotice(editing?'已更新':'已记一笔');
    } catch {setError('保存失败，请检查网络后重试。');}
    finally {lock.current=false;setBusy(false);}
  };
  const edit = row => {setEditing(row.id);setAmount(row.amount);setSubject(row.subject);setDate(row.spent_on);setShowDate(row.spent_on!==today());setNotice('');setError('');window.scrollTo({top:0});amountRef.current?.focus();};
  const remove = async () => {
    if(lock.current||!removing)return;
    lock.current=true;setBusy(true);setError('');
    try {await api.delete('/expenses/'+removing.id);if(editing===removing.id)reset();setRemoving(null);setRevision(v=>v+1);setNotice('已删除');}
    catch {setError('删除失败，请重试。');}
    finally {lock.current=false;setBusy(false);}
  };
  if(!token)return <PageState title="登录后开始记账"><Link className="btn" to="/login">登录</Link></PageState>;
  return <section className="expense-page">
    <h1>记账</h1>
    <form className="expense-entry" onSubmit={save}>
      <label htmlFor="expense-amount">金额（元）</label>
      <div className="expense-amount"><span>¥</span><input id="expense-amount" ref={amountRef} inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="0.00" maxLength={13} disabled={busy}/></div>
      <label htmlFor="expense-subject">消费对象</label>
      <input id="expense-subject" value={subject} onChange={e=>setSubject(e.target.value)} placeholder="例如：早餐、超市、地铁" maxLength={120} disabled={busy}/>
      <div className="expense-date"><button type="button" className="secondary-button" disabled={busy} onClick={()=>setShowDate(v=>!v)} aria-expanded={showDate}><Calendar size={16}/>{!date||date===today()?'今天':date}</button>{showDate&&<input type="date" aria-label="消费日期" value={date||today()} onChange={e=>setDate(e.target.value)} disabled={busy}/>}</div>
      {error&&!removing&&<Notice>{error}</Notice>}
      <Button type="submit" busy={busy} disabled={!valid}>{editing?'保存修改':'记一笔'}</Button>
      {editing&&<Button variant="secondary" disabled={busy} onClick={reset}>取消修改</Button>}
      {notice&&<Notice kind="success" onDismiss={()=>setNotice('')}>{notice}</Notice>}
    </form>
    <div className="expense-summary"><div><span>{month===today().slice(0,7)?'本月支出':'当月支出'}</span><strong>{loading||loadError?'—':'¥'+money(data.total)}</strong></div><div className="expense-month"><button type="button" aria-label="上个月" disabled={busy} onClick={()=>setMonth(m=>shiftMonth(m,-1))}><ChevronLeft size={20}/></button><span>{month}</span><button type="button" aria-label="下个月" disabled={busy} onClick={()=>setMonth(m=>shiftMonth(m,1))}><ChevronRight size={20}/></button></div></div>
    {loading?<PageState kind="loading" title="加载账单…"/>:loadError?<PageState kind="error" title={loadError}><Button onClick={()=>setRevision(v=>v+1)}>重试</Button></PageState>:data.items.length===0?<PageState title="这个月还没有记录" description="从上方记下第一笔消费。"/>:<div className="expense-records">{data.items.map((row,i)=><React.Fragment key={row.id}>{(i===0||data.items[i-1].spent_on!==row.spent_on)&&<h3>{row.spent_on===today()?'今天':row.spent_on}</h3>}<div className="expense-row"><span>{row.subject}</span><strong>¥{money(row.amount)}</strong><button type="button" aria-label={'编辑 '+row.subject} disabled={busy} onClick={()=>edit(row)}><Pencil size={16}/></button><button type="button" aria-label={'删除 '+row.subject} disabled={busy} onClick={()=>{setError('');setRemoving(row);}}><Trash2 size={16}/></button></div></React.Fragment>)}</div>}
    <ConfirmDialog open={!!removing} onClose={()=>{setRemoving(null);setError('');}} onConfirm={remove} busy={busy} title="删除这笔消费？" description={removing?.subject} confirmLabel="删除" error={error}/>
  </section>;
}
