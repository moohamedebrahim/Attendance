import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { subscribe, notify } from '../lib/notify.js';
import '../styles-nt.css';

const GLYPH = { ok: '✓', error: '✗', info: 'i' };

// The window in the middle of the screen: "done" (green), "failed" (red) or "something new for you" (blue).
// Calls that come one after another (like "forgive all") are merged into one window.
export default function ActionDialog({ user, watch, onNavigate }) {
  const { lang } = useI18n();
  const ar = lang === 'ar';
  const [queue, setQueue] = useState([]);
  const buffer = useRef([]);
  const timer = useRef(null);
  const okRef = useRef(null);

  useEffect(() => {
    function flush() {
      const items = buffer.current;
      buffer.current = [];
      if (items.length === 0) return;
      const errors = items.filter((e) => e.type === 'error');
      let dialog;
      if (errors.length > 0) {
        const more = errors.length - 1;
        dialog = { type: 'error', text: errors[0].text + (more > 0 ? (ar ? ` (و ${more} غيرها)` : ` (and ${more} more)`) : '') };
      } else if (items.length === 1) {
        dialog = { type: 'ok', text: ar ? items[0].ar : items[0].en };
      } else {
        dialog = { type: 'ok', text: ar ? `تم تنفيذ ${items.length} عمليات` : `${items.length} actions done` };
      }
      setQueue((q) => [...q, dialog]);
    }

    const off = subscribe((evt) => {
      if (evt.type === 'info') {
        setQueue((q) => [...q, evt]);
        return;
      }
      buffer.current.push(evt);
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, 700);
    });
    return () => { off(); clearTimeout(timer.current); };
  }, [ar]);

  // New answers on my requests while the page is open: checked about once a minute
  useEffect(() => {
    if (!watch || !user) return undefined;
    const key = `attendance_seen_${user.id || user._id || 'me'}`;
    let stopped = false;

    async function check() {
      try {
        const d = await api.get('/inbox');
        const list = (d.updates || []).map((u) => JSON.stringify(u));
        let seen = null;
        try { seen = JSON.parse(localStorage.getItem(key)); } catch { seen = null; }
        const first = !Array.isArray(seen);
        const known = new Set(first ? [] : seen);
        const fresh = list.filter((k) => !known.has(k));
        if (fresh.length > 0 || first) {
          try { localStorage.setItem(key, JSON.stringify([...known, ...fresh].slice(-200))); } catch { /* ignore */ }
        }
        // The very first look only remembers what is already there, it does not announce it
        if (!first && fresh.length > 0 && !stopped) notify({ type: 'info', n: fresh.length });
      } catch { /* the next check tries again */ }
    }

    check();
    const id = setInterval(check, 60000);
    return () => { stopped = true; clearInterval(id); };
  }, [watch, user]);

  const cur = queue[0];

  function close() {
    setQueue((q) => q.slice(1));
  }

  function openNews() {
    close();
    onNavigate('notifications');
  }

  useEffect(() => {
    if (!cur) return undefined;
    if (okRef.current) okRef.current.focus();
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [cur]);

  if (!cur) return null;

  const isInfo = cur.type === 'info';
  const title = cur.type === 'ok'
    ? (ar ? 'تم' : 'Done')
    : cur.type === 'error'
      ? (ar ? 'ماتمّتش العملية' : 'It did not work')
      : (ar ? 'وصلك جديد' : 'Something new');
  const text = isInfo
    ? (ar
      ? (cur.n === 1 ? 'فيه تحديث جديد على طلب من طلباتك' : `فيه ${cur.n} تحديثات جديدة على طلباتك`)
      : (cur.n === 1 ? 'One of your requests has a new update' : `${cur.n} of your requests have new updates`))
    : cur.text;

  return (
    <div className="nt-overlay" onClick={close}>
      <div className={`nt-box ${cur.type}`} role="alertdialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="nt-icon" aria-hidden="true">{GLYPH[cur.type]}</div>
        <h2 className="nt-title">{title}</h2>
        <p className="nt-text" dir="auto">{text}</p>
        <div className="nt-actions">
          {isInfo && <button type="button" className="btn" onClick={openNews}>{ar ? 'افتح الإشعارات' : 'Open notifications'}</button>}
          <button type="button" ref={okRef} className={isInfo ? 'btn secondary' : 'btn'} onClick={close}>{ar ? 'تمام' : 'OK'}</button>
        </div>
      </div>
    </div>
  );
}