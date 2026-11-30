import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { formatTime } from '../lib/month.js';
import { RequestRow, DecideBox, dmy } from '../components/ReqParts.jsx';
import '../styles-req.css';
import '../styles-corr.css';
import '../styles-or.css';
import '../styles-fg.css';

const PILL = { approved: 'ok', rejected: 'bad' };
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/; // 24 hour time like 09:40

// A 24 hour time box: the colon comes by itself (0940 becomes 09:40)
function Time24({ id, value, onChange, required, placeholder = '09:00' }) {
  return (
    <input
      id={id}
      className="cr-time"
      dir="ltr"
      inputMode="numeric"
      autoComplete="off"
      placeholder={placeholder}
      maxLength={5}
      value={value}
      required={required}
      onChange={(e) => {
        const d = e.target.value.replace(/\D/g, '').slice(0, 4);
        onChange(d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d);
      }}
    />
  );
}

const pad = (n) => String(n).padStart(2, '0');

// The time the box starts on: the end of the shift when it is after the check-in, else one hour after the check-in
function defaultTime(it) {
  const d = new Date(it.checkIn);
  const cm = d.getHours() * 60 + d.getMinutes();
  let target = Math.min(cm + 60, 23 * 60 + 59);
  if (TIME.test(it.shiftEnd || '')) {
    const [sh, sm] = it.shiftEnd.split(':').map(Number);
    if (sh * 60 + sm > cm) target = sh * 60 + sm;
  }
  return `${pad(Math.floor(target / 60))}:${pad(target % 60)}`;
}

// "In 09:40 · Out 17:00 · Late" of what is recorded for a day
function Recorded({ current }) {
  const { t, lang } = useI18n();
  const L = (a, e) => (lang === 'ar' ? a : e);
  if (!current) return <>{L('مفيش تسجيل في اليوم ده', 'Nothing is recorded on that day')}</>;
  const status = ['on_time', 'late', 'very_late'].includes(current.status) ? t(`status.${current.status}`) : current.status;
  return (
    <>
      {L('حضر', 'In')} <bdi>{formatTime(current.checkIn)}</bdi>
      {current.checkOut && <> · {L('انصرف', 'Out')} <bdi>{formatTime(current.checkOut)}</bdi></>}
      {' · '}{status}
    </>
  );
}

// ---------- Tab 1: requests sent by employees ----------
function Requests({ onChanged }) {
  const { t, lang } = useI18n();
  const L = (a, e) => (lang === 'ar' ? a : e);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () => api.get('/corrections/requests').then((d) => { setData(d); setFailed(''); }).catch((err) => setFailed(err.message || 'error')),
    []
  );
  useEffect(() => { load(); }, [load]);

  async function decide(r, decision, note) {
    setError('');
    setMessage('');
    setBusy(true);
    try {
      await api.post(`/corrections/requests/${r.id}/decide`, { decision, note });
      setMessage(t(decision === 'approved' ? 'cr.applied' : 'cr.rejectedDone'));
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const times = (r) => (
    <>
      {L('حضور', 'In')} <bdi>{r.checkIn}</bdi>
      {r.checkOut && <> · {L('انصراف', 'Out')} <bdi>{r.checkOut}</bdi></>}
    </>
  );

  if (failed && !data) {
    return (
      <section className="card">
        <div className="error" role="alert">{L('مقدرناش نحمّل الطلبات.', 'Could not load the requests.')} <bdi>{failed}</bdi></div>
        <button type="button" className="btn small secondary" onClick={load}>{L('حاول تاني', 'Try again')}</button>
      </section>
    );
  }
  if (!data) return <p className="muted">{t('common.loading')}</p>;

  return (
    <section className="card">
      <h2>{t('cr.requests')} {data.pending.length > 0 && <span className="badge">{data.pending.length}</span>}</h2>
      {error && <div className="error" role="alert">{error}</div>}
      {message && <div className="notice" role="status">{message}</div>}
      {data.pending.length === 0 && <p className="muted">{L('✓ مفيش طلبات تصحيح مستنية.', '✓ No correction requests are waiting.')}</p>}

      {data.pending.map((r) => (
        <RequestRow
          key={r.id}
          name={r.userName}
          status="pending"
          reason={r.reason}
          meta={<><bdi>{dmy(r.date)}</bdi> · {times(r)}</>}
        >
          <div className="rq-reason">
            <small>{L('المسجل دلوقتي', 'Recorded now')}</small>
            <Recorded current={r.current} />
          </div>
          <DecideBox busy={busy} onDecide={(decision, note) => decide(r, decision, note)} />
        </RequestRow>
      ))}

      {data.recent.length > 0 && (
        <>
          <h3>{t('cr.recent')}</h3>
          {data.recent.map((r) => (
            <div className="line" key={r.id}>
              <div>
                <div><bdi>{r.userName}</bdi> · <bdi>{dmy(r.date)}</bdi> · {times(r)}</div>
                <div className="muted small">
                  <bdi>{r.reason}</bdi>{r.decisionNote ? <> · <bdi>{r.decisionNote}</bdi></> : null}{r.decidedByName ? ` · ${t('cr.by', { name: r.decidedByName })}` : ''}
                </div>
              </div>
              <span className={`pill ${PILL[r.status] || 'grey'}`}>{t(`st.${r.status}`)}</span>
            </div>
          ))}
        </>
      )}
    </section>
  );
}

// ---------- Tab 2: people who forgot to check out ----------
function Forgotten({ onChanged }) {
  const { lang } = useI18n();
  const L = (a, e) => (lang === 'ar' ? a : e);
  const [items, setItems] = useState(null);
  const [failed, setFailed] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [custom, setCustom] = useState(null); // key of the row whose time the person is changing
  const [time, setTime] = useState(''); // that row's time as 24 hour text, '' while it is empty
  const [confirmAll, setConfirmAll] = useState(false);

  const load = useCallback(
    () => api.get('/corrections/forgotten').then((d) => { setItems(d.items); setFailed(''); }).catch((err) => setFailed(err.message || 'error')),
    []
  );
  useEffect(() => { load(); }, [load]);

  const keyOf = (it) => `${it.userId}|${it.date}`;

  async function fix(it, at) {
    setError('');
    setNote('');
    setBusy(keyOf(it));
    try {
      const d = await api.post('/corrections/forgotten/fix', { userId: it.userId, date: it.date, time: at || '' });
      setNote(L(`✓ اتسجّل انصراف ${it.name} الساعة ${d.checkOut}.`, `✓ Check-out of ${it.name} set to ${d.checkOut}.`));
      setCustom(null);
      setTime('');
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  async function fixAll() {
    setError('');
    setNote('');
    setConfirmAll(false);
    setBusy('all');
    let ok = 0;
    let bad = 0;
    for (const it of items.filter((x) => x.canFix)) {
      try {
        await api.post('/corrections/forgotten/fix', { userId: it.userId, date: it.date, time: '' });
        ok += 1;
      } catch {
        bad += 1;
      }
    }
    setNote(L(`✓ اتسجّل انصراف ${ok} يوم${bad ? ` (و${bad} ما نفعش)` : ''}.`, `✓ ${ok} check-out(s) set${bad ? ` (${bad} failed)` : ''}.`));
    await load();
    if (onChanged) onChanged();
    setBusy('');
  }

  if (failed && !items) {
    return (
      <section className="card">
        <div className="error" role="alert">{L('مقدرناش نحمّل القايمة.', 'Could not load the list.')} <bdi>{failed}</bdi></div>
        <button type="button" className="btn small secondary" onClick={load}>{L('حاول تاني', 'Try again')}</button>
      </section>
    );
  }
  if (!items) return <p className="muted">...</p>;
  const fixable = items.filter((x) => x.canFix);

  return (
    <section className="card">
      <h2>{L('نسيوا الانصراف', 'Forgot to check out')} {items.length > 0 && <span className="badge">{items.length}</span>}</h2>
      <p className="muted small">{L('ناس سجّلت حضور ومسجّلتش انصراف. "اعتبره انصرف" بيسجّل الانصراف عند نهاية ميعاد الشغل، من غير ما يغيّر الحضور أو حالته.', 'People who checked in but never checked out. "Set check-out" records the end of the shift, without changing the check-in or its status.')}</p>
      {error && <div className="error" role="alert">{error}</div>}
      {note && <div className="notice" role="status">{note}</div>}
      {items.length === 0 && <p className="muted">{L('✓ مفيش حد نسي الانصراف.', '✓ Nobody forgot to check out.')}</p>}

      {fixable.length > 1 && !confirmAll && (
        <button type="button" className="btn small secondary" disabled={busy !== ''} onClick={() => setConfirmAll(true)}>
          {L('اعتبرهم كلهم انصرفوا عند نهاية الشغل', 'Set all to the end of their shift')} ({fixable.length})
        </button>
      )}
      {confirmAll && (
        <div className="fg-all" role="alert">
          <p>{L(`هيتسجّل لـ ${fixable.length} يوم انصراف عند نهاية ميعاد كل واحد. تأكيد؟`, `This sets a check-out at the end of the shift for ${fixable.length} days. Confirm?`)}</p>
          <div className="actions">
            <button type="button" className="btn small ok" onClick={fixAll}>{L('تأكيد', 'Confirm')}</button>
            <button type="button" className="btn small secondary" onClick={() => setConfirmAll(false)}>{L('رجوع', 'Back')}</button>
          </div>
        </div>
      )}

      {items.map((it) => {
        const k = keyOf(it);
        const open = custom === k;
        const showBox = open || !it.canFix; // when "end of the shift" cannot be used the time box is always there
        const start = defaultTime(it);
        const mine = open ? time : start;
        return (
          <div className="fg-row" key={k}>
            <div className="fg-main">
              <strong><bdi>{it.name}</bdi></strong> · <bdi>{dmy(it.date)}</bdi>
              <div className="fg-meta">
                {L('حضر', 'In')} <bdi>{formatTime(it.checkIn)}</bdi>
                {it.shiftEnd && <> · {L('الشغل لحد', 'Shift ends')} <bdi>{it.shiftEnd}</bdi></>}
              </div>
              {!it.canFix && (
                <div className="fg-meta bad-text">
                  {it.shiftEnd
                    ? <>{L('نهاية الشغل', 'The shift end')} (<bdi>{it.shiftEnd}</bdi>) {L('مش بعد وقت الحضور، اختار وقت الانصراف بنفسك.', 'is not after the check-in, choose the check-out time yourself.')}</>
                    : L('مفيش ميعاد نهاية شغل للموظف ده، اختار وقت الانصراف بنفسك.', 'This person has no shift end, choose the check-out time yourself.')}
                </div>
              )}
            </div>

            {it.canFix && (
              <div className="fg-side">
                <button type="button" className="btn small ok" disabled={busy !== ''} onClick={() => fix(it)}>
                  {L('اعتبره انصرف', 'Set check-out')} <bdi>{it.shiftEnd}</bdi>
                </button>
                <button type="button" className="btn small secondary" disabled={busy !== ''} onClick={() => { setCustom(open ? null : k); setTime(start); }}>
                  {open ? L('إلغاء', 'Cancel') : L('وقت تاني', 'Other time')}
                </button>
              </div>
            )}

            {showBox && (
              <div className="fg-custom">
                <input
                  type="time"
                  lang="en-US"
                  dir="ltr"
                  className="fg-native"
                  aria-label={L('وقت الانصراف', 'Check-out time')}
                  value={mine}
                  onChange={(e) => { setCustom(k); setTime(e.target.value); }}
                />
                <button type="button" className="btn small" disabled={busy !== '' || !TIME.test(mine)} onClick={() => fix(it, mine)}>
                  {L('سجّل الانصراف', 'Save check-out')}
                </button>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}

// ---------- Tab 3: fix a day by hand ----------
function Manual({ onChanged }) {
  const { t, lang } = useI18n();
  const L = (a, e) => (lang === 'ar' ? a : e);
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState(false);
  const [userId, setUserId] = useState('');
  const [date, setDate] = useState('');
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [reason, setReason] = useState('');
  const [current, setCurrent] = useState(undefined); // undefined = not known yet, null = nothing recorded
  const [tick, setTick] = useState(0); // bumps after a save so "recorded now" is read again
  const today = new Date().toLocaleDateString('en-CA'); // 2026-11-10 in the local time zone

  useEffect(() => {
    api.get('/corrections/people')
      .then((d) => setPeople(d.people))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  // What is already recorded for the chosen person and day
  useEffect(() => {
    setCurrent(undefined);
    if (!userId || !date) return undefined;
    let stale = false;
    api.get(`/corrections/people?userId=${userId}&date=${date}`)
      .then((d) => { if (!stale) setCurrent(d.current || null); })
      .catch(() => {});
    return () => { stale = true; };
  }, [userId, date, tick]);

  const who = people.find((p) => p.id === userId);
  const whoName = who ? who.name : t('fx.employeeDefault');

  function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    if (!TIME.test(checkIn) || (checkOut && !TIME.test(checkOut))) {
      setError(L('اكتب الوقت بنظام 24 ساعة، مثلًا 09:00 أو 17:30.', 'Write the time as 24 hours, like 09:00 or 17:30.'));
      return;
    }
    setReview(true);
  }

  async function doSave() {
    setError('');
    setBusy(true);
    try {
      const body = { userId, date, checkIn, reason };
      if (checkOut) body.checkOut = checkOut;
      const d = await api.post('/corrections', body);
      const a = d.attendance;
      const status = a.status === 'on_time' || a.status === 'late' || a.status === 'very_late' ? t(`status.${a.status}`) : a.status;
      setMessage(
        t(d.created ? 'fx.added' : 'fx.updated', { name: whoName, date: a.date, status }) +
        (a.lateMinutes > 0 ? t('fx.lateMin', { n: a.lateMinutes }) : '')
      );
      setCheckIn('');
      setCheckOut('');
      setReason('');
      setTick((n) => n + 1);
      if (onChanged) onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
      setReview(false);
    }
  }

  if (!loading && people.length === 0) {
    return <section className="card">{error && <div className="error" role="alert">{error}</div>}<p className="muted">{t('fx.nobody')}</p></section>;
  }

  return (
    <section className="card">
      <h2>{t('fx.title')}</h2>
      <p className="muted small">{t('fx.help')}</p>
      {error && <div className="error" role="alert">{error}</div>}
      {message && <div className="notice" role="status">{message}</div>}
      <form className="cr-form" onSubmit={handleSubmit}>
        <div className="cr-grid">
          <div>
            <label htmlFor="cuser">{t('fx.employee')}</label>
            <select id="cuser" value={userId} onChange={(e) => { setUserId(e.target.value); setReview(false); }} required>
              <option value="">{t('fx.choose')}</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>{p.name} ({t('fx.shift', { time: p.shiftStart })})</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="cdate">{t('fx.date')}</label>
            <input id="cdate" type="date" max={today} value={date} onChange={(e) => { setDate(e.target.value); setReview(false); }} required />
          </div>
        </div>

        {userId && date && current !== undefined && (
          <div className="cr-current" role="status">
            <small>{L('المسجل دلوقتي', 'Recorded now')}</small>
            <div><Recorded current={current} /></div>
          </div>
        )}

        <div className="cr-grid">
          <div>
            <label htmlFor="cin">{t('fx.in')} <span className="muted small">(24h)</span></label>
            <Time24 id="cin" value={checkIn} onChange={(v) => { setCheckIn(v); setReview(false); }} required />
          </div>
          <div>
            <label htmlFor="cout">{t('fx.out')}</label>
            <Time24 id="cout" value={checkOut} onChange={(v) => { setCheckOut(v); setReview(false); }} />
          </div>
        </div>

        <div>
          <label htmlFor="creason">{t('fx.reason')}</label>
          <input id="creason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} required />
        </div>

        {!review && <button className="btn" type="submit" disabled={busy}>{t('fx.save')}</button>}
      </form>

      {review && (
        <div className="cr-review" role="alertdialog" aria-label={L('تأكيد التصحيح', 'Confirm the correction')}>
          <strong><bdi>{whoName}</bdi> — <bdi>{dmy(date)}</bdi></strong>
          <p>{current ? L('هتتغيّر أوقات التسجيل الموجود.', 'The existing record will be changed.') : L('هيتضاف تسجيل جديد.', 'A new record will be added.')}</p>
          <p>{L('حضور', 'In')} <bdi>{checkIn}</bdi>{checkOut ? <> · {L('انصراف', 'Out')} <bdi>{checkOut}</bdi></> : null}</p>
          <p className="bad-text">{L('ده بيأثر على حالة اليوم والخصم.', 'This changes the status of the day and the deduction.')}</p>
          <div className="actions">
            <button type="button" className="btn ok" disabled={busy} onClick={doSave}>{L('تأكيد وحفظ', 'Confirm and save')}</button>
            <button type="button" className="btn secondary" disabled={busy} onClick={() => setReview(false)}>{L('رجوع', 'Back')}</button>
          </div>
        </div>
      )}
    </section>
  );
}

// Owner (everyone) and department managers (own team): correction requests, forgotten check-outs, and fixing a day by hand.
// `initial` (optional) is the tab to open first: 'requests' | 'forgotten' | 'manual'.
export default function Corrections({ initial }) {
  const { lang } = useI18n();
  const L = (a, e) => (lang === 'ar' ? a : e);
  const [tab, setTab] = useState(initial || null);
  const [counts, setCounts] = useState(null);

  const refresh = useCallback(() => api.get('/corrections/requests/counts')
    .then((d) => {
      const c = { requests: d.pending || 0, forgotten: d.forgotten || 0 };
      setCounts(c);
      setTab((k) => k || (c.requests ? 'requests' : c.forgotten ? 'forgotten' : 'requests'));
    })
    .catch(() => {
      setCounts({ requests: 0, forgotten: 0 });
      setTab((k) => k || 'requests');
    }), []);
  useEffect(() => { refresh(); }, [refresh]);

  if (!counts || !tab) return <p className="muted">...</p>;

  const tabs = [
    ['requests', L('طلبات التصحيح', 'Correction requests'), counts.requests],
    ['forgotten', L('نسيوا الانصراف', 'Forgot to check out'), counts.forgotten],
    ['manual', L('تعديل يدوي', 'Edit by hand'), 0],
  ];

  return (
    <div className="stack">
      <div className="or-kinds" role="tablist">
        {tabs.map(([key, label, n]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={`or-kind${tab === key ? ' on' : ''}`} onClick={() => { setTab(key); refresh(); }}>
            {label}
            {n > 0 && <span className="or-n">{n}</span>}
          </button>
        ))}
      </div>

      {tab === 'requests' && <Requests key="requests" onChanged={refresh} />}
      {tab === 'forgotten' && <Forgotten key="forgotten" onChanged={refresh} />}
      {tab === 'manual' && <Manual key="manual" onChanged={refresh} />}
    </div>
  );
}