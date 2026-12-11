import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Upload } from 'lucide-react';
import api from '../api';
import { Button, Modal, Notice, PageState } from './ui';
import './PersonalWallet.css';

const storageKey = 'myblog-wallet-snapshots';
const categories = ['灵活取用', '稳健理财', '进阶理财'];
const currency = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY' });
const formatMoney = cents => currency.format(cents / 100);
const emptyAmounts = ['', '', '', ''];
const sum = amounts => amounts.slice(0, 3).reduce((total, amount) => total + amount, 0);
const maxImageBytes = 8 * 1024 * 1024;

function today() {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map(part => String(part).padStart(2, '0')).join('-');
}

function readSnapshots() {
  const records = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
  if (!Array.isArray(records)) throw new Error('Invalid wallet history');
  return records;
}

function toCents(value) {
  const amount = value.trim().replace(/^[¥￥]/, '');
  if (!/^(?:\d{1,12}|\d{1,3}(?:,\d{3}){1,3})(?:\.\d{1,2})?$/.test(amount)) return null;
  const [whole, fraction = ''] = amount.replaceAll(',', '').split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

function Delta({ value }) {
  if (value == null) return <span className="wallet-muted">—</span>;
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return <span className={value < 0 ? 'wallet-negative' : value > 0 ? 'wallet-positive' : 'wallet-muted'}>
    {sign}{formatMoney(Math.abs(value))}
  </span>;
}

export default function PersonalWallet() {
  const [snapshots, setSnapshots] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState('');
  const [amounts, setAmounts] = useState(emptyAmounts);
  const [paste, setPaste] = useState('');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const request = useRef(null);

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    function refresh() {
      try {
        setSnapshots(readSnapshots());
        setLoadError('');
      } catch {
        setLoadError('无法读取当前浏览器里的钱包记录。');
      }
    }
    refresh();
    window.addEventListener('storage', refresh);
    return () => window.removeEventListener('storage', refresh);
  }, []);

  const [latest, previous] = snapshots;
  const existing = snapshots.some(row => row.date === date);
  const cents = amounts.map(toCents);
  const complete = cents.slice(0, 3).every(amount => amount != null);
  const total = complete ? sum(cents) : null;

  function start(mode, snapshot) {
    setDate(snapshot?.date ?? today());
    setAmounts(snapshot ? [...snapshot.amounts, sum(snapshot.amounts)].map(amount => (amount / 100).toFixed(2)) : emptyAmounts);
    setPaste('');
    setFile(null);
    setError('');
    setOpen(mode);
  }

  function pasteAmounts() {
    const fields = paste.trim().split(/\s*[｜|]\s*|\s+/);
    if (fields.length !== 4 || fields.some(field => toCents(field) == null)) {
      setError('请依次粘贴灵活取用、稳健理财、进阶理财、总资产，中间用竖线分隔。');
      return;
    }
    setAmounts(fields);
    setError('');
  }

  function saveSnapshot(recordDate, balances) {
    try {
      const records = readSnapshots();
      const next = [...records.filter(row => row.date !== recordDate), { date: recordDate, amounts: balances }]
        .sort((left, right) => right.date.localeCompare(left.date));
      localStorage.setItem(storageKey, JSON.stringify(next));
      setSnapshots(next);
      setOpen(false);
      setNotice(`已保存 ${recordDate} 的资产记录，总资产 ${formatMoney(sum(balances))}。`);
    } catch {
      setError('无法保存钱包记录，请检查当前浏览器的存储权限。');
    }
  }

  function save(event) {
    event.preventDefault();
    setError('');
    if (total == null || (amounts[3].trim() && cents[3] !== total)) {
      setError('请检查金额。截图总资产应与三项余额之和一致。');
      return;
    }
    saveSnapshot(date, cents.slice(0, 3));
  }

  async function upload(event) {
    event.preventDefault();
    if (!file || !date || request.current) return;
    if (file.size > maxImageBytes) {
      setError('截图不能超过 8 MB。');
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post('/wallet/recognize', file, {
        signal: controller.signal,
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
      });
      if (controller.signal.aborted) return;
      if (!Array.isArray(data?.amounts) || data.amounts.length !== 3 ||
          data.amounts.some(amount => !Number.isSafeInteger(amount) || amount < 0) ||
          data.total !== sum(data.amounts)) {
        setError('识别结果校验失败，请重试。');
        return;
      }
      saveSnapshot(date, data.amounts);
    } catch (err) {
      if (controller.signal.aborted) return;
      const detail = err.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : err.response?.status === 413
        ? '截图不能超过 8 MB。' : '截图上传失败，请检查网络后重试。');
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <section className="wallet-page">
    <Link className="wallet-back" to="/expenses"><ArrowLeft size={16} aria-hidden="true"/>记账</Link>
    <header className="wallet-heading">
      <h1>个人钱包</h1>
      <Button disabled={!!loadError} onClick={() => start('upload')} aria-haspopup="dialog"><Upload size={16} aria-hidden="true"/>上传截图</Button>
    </header>
    <p className="wallet-muted wallet-local">记录保存在当前浏览器。</p>
    {notice && <Notice kind="success" onDismiss={() => setNotice('')}>{notice}</Notice>}
    {loadError ? <Notice>{loadError}</Notice> : latest ? <>
      <section className="wallet-summary" aria-label="最新资产">
        <div className="wallet-summary-top"><span>总资产</span><time dateTime={latest.date}>{latest.date}</time></div>
        <strong>{formatMoney(sum(latest.amounts))}</strong>
        <p>{previous ? <>较 <time dateTime={previous.date}>{previous.date}</time> <Delta value={sum(latest.amounts) - sum(previous.amounts)}/></> : '首条记录'}</p>
      </section>
      <section className="wallet-details" aria-label="资产分项">
        <div className="wallet-detail-head"><span>资产类别</span><span>余额</span><span>较上次</span></div>
        {categories.map((category, index) => <div key={category}>
          <span>{category}</span><strong>{formatMoney(latest.amounts[index])}</strong>
          <Delta value={previous ? latest.amounts[index] - previous.amounts[index] : null}/>
        </div>)}
      </section>
      <section className="wallet-history">
        <h2>历史记录</h2>
        {snapshots.map((snapshot, index) => <details key={snapshot.date}>
          <summary>
            <time dateTime={snapshot.date}>{snapshot.date}</time>
            <strong>{formatMoney(sum(snapshot.amounts))}</strong>
            <Delta value={snapshots[index + 1] ? sum(snapshot.amounts) - sum(snapshots[index + 1].amounts) : null}/>
          </summary>
          <dl>{categories.map((category, categoryIndex) => <div key={category}>
            <dt>{category}</dt><dd>{formatMoney(snapshot.amounts[categoryIndex])}</dd>
            <dd aria-label="较上次"><Delta value={snapshots[index + 1] ? snapshot.amounts[categoryIndex] - snapshots[index + 1].amounts[categoryIndex] : null}/></dd>
          </div>)}</dl>
          <Button variant="secondary" onClick={() => start('manual', snapshot)} aria-haspopup="dialog">更正记录</Button>
        </details>)}
      </section>
    </> : <PageState title="还没有资产记录" description="上传资产概览截图，之后就能看到每次的余额变化。"/>}

    <Modal id="wallet-upload-dialog" open={open === 'upload'} onClose={() => setOpen(false)} title="上传资产截图" busy={busy}>
      {open === 'upload' && <form className="wallet-form" onSubmit={upload}>
        <label>截图日期<input type="date" required value={date} disabled={busy} onChange={event => setDate(event.target.value)}/></label>
        <label>资产概览截图<input type="file" required accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => {
          setFile(event.target.files[0] ?? null);
          setError('');
        }}/></label>
        <p className="wallet-muted">截图会发送给 DeepSeek 识别，校验通过后自动保存金额。</p>
        {existing && <p className="wallet-muted">识别成功后会更新该日期的记录。</p>}
        {error && <Notice>{error}</Notice>}
        <Button type="submit" busy={busy} disabled={!file || !date}>{busy ? '正在识别' : '上传并入账'}</Button>
        <Button variant="secondary" disabled={busy} onClick={() => start('manual')}>手动记录</Button>
      </form>}
    </Modal>

    <Modal id="wallet-dialog" open={open === 'manual'} onClose={() => setOpen(false)} title="记录资产余额">
      <form className="wallet-form" onSubmit={save}>
        <label>截图日期<input type="date" required value={date} onChange={event => setDate(event.target.value)}/></label>
        <div className="wallet-paste">
          <label>粘贴截图识别结果<input value={paste} onChange={event => setPaste(event.target.value)} placeholder="灵活取用 | 稳健理财 | 进阶理财 | 总资产"/></label>
          <Button variant="secondary" disabled={!paste.trim()} onClick={pasteAmounts}>填入</Button>
        </div>
        <div className="wallet-fields">
          {[...categories, '截图总资产（选填）'].map((category, index) => <label key={category}>{category}
            <input inputMode="decimal" required={index < 3} placeholder="0.00" value={amounts[index]} onChange={event => {
              setAmounts(amounts.map((amount, position) => position === index ? event.target.value : amount));
            }}/>
          </label>)}
        </div>
        {total != null && <p className="wallet-muted">三项合计 {formatMoney(total)}</p>}
        {existing && <p className="wallet-muted">保存后会更新该日期的记录。</p>}
        {error && <Notice>{error}</Notice>}
        <Button type="submit">{existing ? '更新记录' : '保存记录'}</Button>
      </form>
    </Modal>
  </section>;
}
