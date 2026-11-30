import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { localizeError } from '../lib/errors.js';
import { formatTime } from '../lib/month.js';
import { fmtMin } from '../lib/duration.js';
import '../styles-or.css';
import '../styles-decisions.css';

// 2026-11-09 -> 09/11/2026 (kept left-to-right inside Arabic text)
const dmy = (k) => {
  const [y, m, d] = String(k).split('-');
  return `\u2066${d}/${m}/${y}\u2069`;
};
const pad = (n) => String(n).padStart(2, '0');

// "Forgive all" / "Deduct all" only touch days whose full deduction is this much or less.
// Bigger ones always stay for a single decision.
const BULK_MAX = 200;
const dmyOf = (iso) => {
  const d = new Date(iso);
  return dmy(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
};

// Very late days and absences. The owner decides at once (from 0 = forgiven to the full amount).
// The department manager sees the decision and can ask for a change; he can also give an early opinion (optional).
export default function Decisions() {
  const { t, lang } = useI18n();
  const ar = lang === 'ar';
  const L = (a, e) => (ar ? a : e);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [amounts, setAmounts] = useState({});
  const [notes, setNotes] = useState({});
  const [modes, setModes] = useState({}); // 'zero' | 'full' | 'custom' per day
  const [answerNotes, setAnswerNotes] = useState({});
  const [tab, setTab] = useState(null);
  const [editing, setEditing] = useState(null); // key of a latest decision being changed
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState('');
  const [bulk, setBulk] = useState(null); // 'zero' | 'full' while the owner is asked to confirm

  const load = useCallback(() => api.get('/decisions/pending')
    .then((d) => { setData(d); setFailed(false); })
    .catch(() => setFailed(true)), []);
  useEffect(() => { load(); }, [load]);

  if (failed && !data) {
    return (
      <section className="card">
        <h2>{L('القرارات', 'Decisions')}</h2>
        <div className="error" role="alert">{L('مقدرناش نحمّل القرارات.', 'Could not load the decisions.')}</div>
        <button type="button" className="btn small secondary" onClick={load}>{L('حاول تاني', 'Try again')}</button>
      </section>
    );
  }
  if (!data) return <p className="muted">{L('جاري التحميل...', 'Loading...')}</p>;

  const owner = data.isOwner !== false;
  const reviews = data.reviews || [];
  if (data.items.length === 0 && data.recent.length === 0 && reviews.length === 0) {
    return (
      <section className="card">
        <h2>{L('القرارات', 'Decisions')}</h2>
        {done && <div className="notice" role="status">{done}</div>}
        <p className="muted">{L('✓ مفيش أيام مستنية قرار.', '✓ No days are waiting for a decision.')}</p>
      </section>
    );
  }

  let cur = tab || (owner ? 'ready' : 'decided');
  if (owner && cur === 'reviews' && reviews.length === 0) cur = 'ready';
  if (owner && cur === 'decided') cur = 'ready';
  if (!owner && cur !== 'open') cur = 'decided';

  const keyOf = (it) => `${it.userId}|${it.date}`;
  const money = (n) => `${n} ${L('ج', 'EGP')}`;
  const kindText = (it) => (it.status === 'absent'
    ? (it.remoteFailed ? L('غياب (شغل عن بُعد من غير إثبات مقبول)', 'Absent (remote work without an accepted proof)') : L('غياب', 'Absent'))
    : L(`تأخير كبير · ${fmtMin(it.lateMinutes, 'ar')}`, `Very late · ${fmtMin(it.lateMinutes, 'en')}`));
  const kindShort = (s) => (s === 'absent' ? L('غياب', 'Absent') : L('تأخير كبير', 'Very late'));
  const drop = (k) => (o) => { const c = { ...o }; delete c[k]; return c; };

  const valueOf = (it) => {
    const k = keyOf(it);
    if (amounts[k] !== undefined) return amounts[k];
    if (it.opinion) return it.opinion.amount;
    return it.initial !== undefined ? it.initial : it.full;
  };
  const noteOf = (it) => {
    const k = keyOf(it);
    if (notes[k] !== undefined) return notes[k];
    if (it.opinion && it.opinion.note) return it.opinion.note;
    return it.initialNote || '';
  };
  const modeOf = (it) => {
    const m = modes[keyOf(it)];
    if (m) return m;
    const v = Number(valueOf(it));
    if (v === 0) return 'zero';
    return v === it.full ? 'full' : 'custom';
  };

  function pick(it, m) {
    const k = keyOf(it);
    setModes({ ...modes, [k]: m });
    if (m === 'zero') setAmounts({ ...amounts, [k]: 0 });
    else if (m === 'full') setAmounts({ ...amounts, [k]: it.full });
    else {
      const v = Number(valueOf(it));
      if (v === 0 || v === it.full) setAmounts({ ...amounts, [k]: Math.round(it.full / 2) });
    }
  }

  // action: 'decide' (owner) | 'opinion' (manager, before the decision) | 'review' (manager, asks for a change)
  // override = { amount, note } sends those values as they are (the "accept the manager's opinion" button)
  async function send(it, action, override) {
    const k = keyOf(it);
    const raw = override ? override.amount : valueOf(it);
    const amount = Number(raw);
    const note = override ? override.note : noteOf(it);
    setError('');
    setDone('');
    if (raw === '' || !Number.isInteger(amount) || amount < 0 || amount > it.full) {
      setError(L(`المبلغ لازم يكون رقم صحيح من 0 لحد ${it.full}.`, `The amount must be a whole number from 0 to ${it.full}.`));
      return;
    }
    if (action === 'review') {
      if (amount === it.initial) {
        setError(L('اختار مبلغ غير قرار المالك.', "Choose an amount different from the owner's decision."));
        return;
      }
      if (!note.trim()) {
        setError(L('اكتب سبب طلب التعديل.', 'Write the reason for the change.'));
        return;
      }
    }
    setBusy(k);
    try {
      await api.post(`/decisions/${action}`, { userId: it.userId, date: it.date, amount, note });
      setDone(action === 'decide'
        ? (it.initial !== undefined ? L('القرار اتعدّل.', 'The decision was changed.') : L('اتسجّل القرار.', 'The decision was saved.'))
        : action === 'review'
          ? L('طلب التعديل اتبعت للمالك. القرار الحالي ساري لحد ما يرد.', 'Your request was sent to the owner. The decision stays valid until he answers.')
          : L('رأيك اتبعت للمالك.', 'Your opinion was sent to the owner.'));
      // let the saved values come back from the server
      setAmounts(drop(k));
      setModes(drop(k));
      setNotes(drop(k));
      setEditing(null);
      load();
    } catch (e) {
      setError(localizeError(e.message));
    } finally {
      setBusy('');
    }
  }

  // the owner decides all the small days at once: 'zero' = forgive, 'full' = the full deduction of each day
  async function runBulk(kind) {
    const list = data.items.filter((it) => it.canDecide && it.full <= BULK_MAX);
    setError('');
    setDone('');
    setBusy('bulk');
    let ok = 0;
    let fail = 0;
    let firstError = '';
    for (const it of list) {
      try {
        await api.post('/decisions/decide', { userId: it.userId, date: it.date, amount: kind === 'zero' ? 0 : it.full, note: '' });
        ok += 1;
      } catch (e) {
        fail += 1;
        if (!firstError) firstError = localizeError(e.message);
      }
    }
    setBulk(null);
    setBusy('');
    setDone(L(
      `اتسجّل قرار ${ok} يوم${kind === 'zero' ? ' (سماح)' : ' (خصم كامل)'}.`,
      `${ok} day(s) decided${kind === 'zero' ? ' (forgiven)' : ' (full deduction)'}.`
    ));
    if (fail > 0) {
      setError(L(`${fail} يوم معداش: ${firstError}`, `${fail} day(s) failed: ${firstError}`));
    }
    load();
  }

  // the owner answers a change request of a manager
  async function answer(rv, accept) {
    const k = keyOf(rv);
    setError('');
    setDone('');
    setBusy(k);
    try {
      await api.post('/decisions/review/answer', { userId: rv.userId, date: rv.date, accept, note: answerNotes[k] || '' });
      setDone(accept
        ? L('اتقبل التعديل واتغيّر القرار.', 'Accepted: the decision was changed.')
        : L('اترفض التعديل وقرارك زي ما هو.', 'Rejected: your decision stays.'));
      setAnswerNotes(drop(k));
      load();
    } catch (e) {
      setError(localizeError(e.message));
    } finally {
      setBusy('');
    }
  }

  // the choices, the note and the confirm button of one day
  function renderForm(it, action) {
    const k = keyOf(it);
    const mode = modeOf(it);
    const raw = valueOf(it);
    const amt = Number(raw);
    const valid = raw !== '' && Number.isInteger(amt) && amt >= 0 && amt <= it.full;
    let confirmText;
    if (action === 'decide') {
      confirmText = valid ? (amt === 0 ? L('تأكيد: سماح', 'Confirm: forgive') : L(`تأكيد: خصم ${amt} ج`, `Confirm: deduct ${amt} EGP`)) : L('تأكيد القرار', 'Confirm decision');
    } else if (action === 'review') {
      confirmText = L('إرسال طلب التعديل', 'Send the change request');
    } else {
      confirmText = it.opinion ? L('تعديل رأيي', 'Update my opinion') : L('إرسال رأيي', 'Send my opinion');
    }
    return (
      <div className="dc-form">
        <div className="dc-choices" role="group" aria-label={L('مبلغ الخصم', 'Deduction')}>
          <button type="button" className="dc-choice" aria-pressed={mode === 'zero'} onClick={() => pick(it, 'zero')}>
            <b>{L('سماح', 'Forgive')}</b>
            <small>{L('من غير خصم', 'No deduction')}</small>
          </button>
          <button type="button" className="dc-choice" aria-pressed={mode === 'full'} onClick={() => pick(it, 'full')}>
            <b>{L('خصم كامل', 'Full deduction')}</b>
            <small><bdi>{money(it.full)}</bdi></small>
          </button>
          <button type="button" className="dc-choice" aria-pressed={mode === 'custom'} onClick={() => pick(it, 'custom')}>
            <b>{L('مبلغ تاني', 'Other amount')}</b>
            <small>{L('اكتبه بنفسك', 'Type it')}</small>
          </button>
        </div>

        {mode === 'custom' && (
          <label className="dc-amount">
            <span>{L(`مبلغ الخصم (من 0 لحد ${it.full})`, `Deduction (0 to ${it.full})`)}</span>
            <input type="number" min="0" max={it.full} step="1" value={raw} onChange={(e) => setAmounts({ ...amounts, [k]: e.target.value })} />
          </label>
        )}

        <input
          placeholder={action === 'review' ? L('سبب طلب التعديل (مطلوب)', 'Reason for the change (required)') : L('ملاحظة (اختياري)', 'Note (optional)')}
          value={noteOf(it)}
          onChange={(e) => setNotes({ ...notes, [k]: e.target.value })}
          maxLength={300}
        />
        <div className="actions">
          <button className="btn small ok" type="button" disabled={busy === k} onClick={() => send(it, action)}>{confirmText}</button>
          {action === 'decide' && it.opinion && it.initial === undefined && (
            <button className="btn small secondary" type="button" disabled={busy === k} onClick={() => send(it, 'decide', { amount: it.opinion.amount, note: it.opinion.note || '' })}>
              {L('اعتمد رأي المدير', "Accept the manager's opinion")} (<bdi>{money(it.opinion.amount)}</bdi>)
            </button>
          )}
        </div>
        {action === 'decide' && valid && (
          <p className="dc-hint">
            {amt === 0
              ? <>{L('مش هيتخصم حاجة من', 'Nothing will be deducted from')} <bdi>{it.name}</bdi>.</>
              : <>{L('هيتخصم', 'Will deduct')} <bdi>{money(amt)}</bdi> {L('من', 'from')} <bdi>{it.name}</bdi>.</>}
          </p>
        )}
      </div>
    );
  }

  // an undecided day
  function renderItem(it) {
    const k = keyOf(it);
    const action = it.canDecide ? 'decide' : 'opinion';
    return (
      <div key={k} className="dc-item">
        <div className="dc-head">
          <span className="dc-avatar" aria-hidden="true">{Array.from(it.name || '?')[0]}</span>
          <div className="dc-main">
            <div className="dc-name">
              <strong><bdi>{it.name}</bdi></strong>
              <span className={`pill ${it.status === 'absent' ? 'bad' : 'warn'}`}>{kindText(it)}</span>
            </div>
            <div className="dc-meta">{dmy(it.date)}{it.department ? <> · <bdi>{it.department}</bdi></> : null}</div>
          </div>
        </div>

        <ul className="dc-facts">
          <li>{L('الخصم الكامل', 'Full deduction')} <bdi>{money(it.full)}</bdi></li>
          {it.shiftStart && <li>{L('ميعاد الشغل', 'Shift')} <bdi>{it.shiftStart}–{it.shiftEnd}</bdi></li>}
          {it.checkIn && <li>{L('حضر', 'Checked in')} <bdi>{formatTime(it.checkIn)}</bdi></li>}
          {it.permission && (
            <li>{L('عنده إذن', 'Permission')} <bdi>{it.permission.from}–{it.permission.to}</bdi> ({t(`my.status.${it.permission.status}`)})</li>
          )}
          {it.monthLates > 0 && <li>{L('تأخيرات الشهر', 'Lates this month')} <bdi>{it.monthLates}</bdi></li>}
          {it.monthAbsent > 0 && <li>{L('غياب الشهر', 'Absences this month')} <bdi>{it.monthAbsent}</bdi></li>}
        </ul>

        {it.opinion && (
          <div className="dc-opinion">
            {!it.canDecide
              ? L('رأيك', 'Your opinion')
              : <>{L('رأي المدير', 'Manager opinion')}{it.opinion.byName ? <> (<bdi>{it.opinion.byName}</bdi>)</> : null}</>}
            {' '}<bdi>{money(it.opinion.amount)}</bdi>
            {it.opinion.note ? <> — <bdi>{it.opinion.note}</bdi></> : null}
          </div>
        )}

        {!it.canDecide && it.opinion && (
          <div className="dc-state">
            <span className="pill ok">{L('رأيك اتبعت للمالك. تقدر تعدّله لحد ما يقرر', 'Your opinion was sent to the owner. You can change it until he decides')}</span>
          </div>
        )}

        {renderForm(it, action)}
      </div>
    );
  }

  // a decision that is already made
  function renderRecent(r) {
    const rk = keyOf(r);
    const open = editing === rk;
    const rv = r.review;
    const pseudo = owner
      ? { ...r, canDecide: true, opinion: null, initial: r.amount, initialNote: r.note }
      : { ...r, canDecide: false, opinion: null, initial: r.amount, initialNote: '' };
    return (
      <div key={rk} className="dc-recent">
        <div className="line">
          <div>
            <div><bdi>{r.name}</bdi> · {dmy(r.date)}</div>
            <div className="muted small">
              {kindShort(r.status)}
              {r.note ? <> · <bdi>{r.note}</bdi></> : null}{r.forced ? L(' · بدون رأي المدير', ' · without the manager opinion') : ''}
            </div>
            {r.at && (
              <div className="muted small">
                {L('اتقرر', 'Decided')} {dmyOf(r.at)}{r.byName ? <> {L('بواسطة', 'by')} <bdi>{r.byName}</bdi></> : null}
              </div>
            )}
          </div>
          <div className="dc-recent-side">
            <span className={`pill ${r.amount === 0 ? 'ok' : 'bad'}`}><bdi>{r.amount === 0 ? L('سماح', 'Forgiven') : money(r.amount)}</bdi></span>
            {(owner || r.canRequest) && (
              <button
                type="button"
                className="btn small secondary"
                onClick={() => {
                  setAmounts(drop(rk)); setModes(drop(rk)); setNotes(drop(rk));
                  setEditing(open ? null : rk);
                }}
              >
                {open ? L('إلغاء', 'Cancel') : owner ? L('تعديل', 'Change') : L('اطلب تعديل', 'Ask for a change')}
              </button>
            )}
          </div>
        </div>

        {rv && (
          <div className="dc-state">
            {rv.status === 'pending' && (
              <span className="pill warn">
                {owner
                  ? <>{L('المدير طلب تعديل إلى', 'The manager asks to change it to')} <bdi>{money(rv.amount)}</bdi></>
                  : <>{L('طلبك مستني رد المالك', 'Your request waits for the owner')} (<bdi>{money(rv.amount)}</bdi>)</>}
              </span>
            )}
            {rv.status === 'accepted' && <span className="pill ok">{L('التعديل اتقبل', 'The change was accepted')}{rv.ownerNote ? <> · <bdi>{rv.ownerNote}</bdi></> : null}</span>}
            {rv.status === 'rejected' && <span className="pill grey">{L('التعديل اترفض', 'The change was rejected')}{rv.ownerNote ? <> · <bdi>{rv.ownerNote}</bdi></> : null}</span>}
          </div>
        )}

        {open && renderForm(pseudo, owner ? 'decide' : 'review')}
      </div>
    );
  }

  // a change request that waits for the owner
  function renderReview(rv) {
    const k = keyOf(rv);
    return (
      <div key={k} className="dc-item">
        <div className="dc-head">
          <span className="dc-avatar" aria-hidden="true">{Array.from(rv.name || '?')[0]}</span>
          <div className="dc-main">
            <div className="dc-name">
              <strong><bdi>{rv.name}</bdi></strong>
              <span className={`pill ${rv.status === 'absent' ? 'bad' : 'warn'}`}>{kindShort(rv.status)}</span>
            </div>
            <div className="dc-meta">{dmy(rv.date)}</div>
          </div>
        </div>

        <ul className="dc-facts">
          <li>{L('قرارك الحالي', 'Your decision')} <bdi>{rv.amount === 0 ? L('سماح', 'Forgiven') : money(rv.amount)}</bdi></li>
          <li>{L('المدير طلب', 'The manager asks')} <bdi>{rv.reqAmount === 0 ? L('سماح', 'Forgiven') : money(rv.reqAmount)}</bdi></li>
          <li>{L('الخصم الكامل', 'Full deduction')} <bdi>{money(rv.full)}</bdi></li>
        </ul>

        <div className="dc-req">
          {rv.managerName ? <><bdi>{rv.managerName}</bdi>: </> : null}<bdi>{rv.reqNote}</bdi>
        </div>

        <div className="dc-answer">
          <input
            placeholder={L('ملاحظة للمدير (اختياري)', 'Note for the manager (optional)')}
            value={answerNotes[k] || ''}
            onChange={(e) => setAnswerNotes({ ...answerNotes, [k]: e.target.value })}
            maxLength={300}
          />
          <div className="actions">
            <button type="button" className="btn small ok" disabled={busy === k} onClick={() => answer(rv, true)}>
              {rv.reqAmount === 0 ? L('اقبل: سماح', 'Accept: forgive') : L(`اقبل: خصم ${rv.reqAmount} ج`, `Accept: deduct ${rv.reqAmount} EGP`)}
            </button>
            <button type="button" className="btn small secondary" disabled={busy === k} onClick={() => answer(rv, false)}>
              {L('ارفض وخلّي قراري', 'Reject, keep my decision')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // the bar above the list of the owner: forgive / deduct all the small days
  function renderBulk() {
    const mine = data.items.filter((it) => it.canDecide);
    const small = mine.filter((it) => it.full <= BULK_MAX);
    const left = mine.length - small.length;
    if (small.length === 0) return null;
    const total = small.reduce((sum, it) => sum + it.full, 0);
    const leftText = left > 0
      ? L(` (${left} فوق ${BULK_MAX} ج هيتسابوا لقرارك)`, ` (${left} above ${BULK_MAX} EGP are left for you)`)
      : '';
    return (
      <div className="dc-bulk">
        <p className="muted small">
          {L(`قرار سريع لـ ${small.length} يوم خصمهم الكامل ${BULK_MAX} ج أو أقل`, `Quick decision for ${small.length} day(s) with a full deduction of ${BULK_MAX} EGP or less`)}
          {leftText}
        </p>
        {bulk === null ? (
          <div className="actions">
            <button type="button" className="btn small secondary" disabled={busy !== ''} onClick={() => setBulk('zero')}>
              {L(`سماح للكل (${small.length})`, `Forgive all (${small.length})`)}
            </button>
            <button type="button" className="btn small secondary" disabled={busy !== ''} onClick={() => setBulk('full')}>
              {L(`خصم كامل على الكل (${small.length})`, `Full deduction for all (${small.length})`)}
            </button>
          </div>
        ) : (
          <div className="notice" role="alert">
            <p>
              {bulk === 'zero'
                ? L(`هتسمح لـ ${small.length} يوم من غير أي خصم.`, `You will forgive ${small.length} day(s) with no deduction.`)
                : <>{L(`هتخصم الخصم الكامل على ${small.length} يوم، المجموع`, `You will deduct the full amount on ${small.length} day(s), in total`)} <bdi>{money(total)}</bdi>.</>}
              {' '}{L('القرار بيتحسب على طول.', 'The decision counts at once.')}
            </p>
            <div className="actions">
              <button type="button" className="btn small ok" disabled={busy === 'bulk'} onClick={() => runBulk(bulk)}>
                {busy === 'bulk' ? L('جاري التنفيذ...', 'Working...') : L('تأكيد', 'Confirm')}
              </button>
              <button type="button" className="btn small secondary" disabled={busy === 'bulk'} onClick={() => setBulk(null)}>
                {L('إلغاء', 'Cancel')}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  const tabButton = (key, label, n, grey) => (
    <button type="button" role="tab" aria-selected={cur === key} className={`or-kind${cur === key ? ' on' : ''}`} onClick={() => setTab(key)}>
      {label}
      {n > 0 && <span className={`or-n${grey ? ' grey' : ''}`}>{n}</span>}
    </button>
  );

  return (
    <div className="stack">
      {error && <div className="error" role="alert">{error}</div>}
      {done && <div className="notice" role="status">{done}</div>}

      {owner ? (
        <>
          <section className="card">
            <div className="or-kinds" role="tablist">
              {tabButton('ready', L('جاهزة لقرارك', 'Ready for you'), data.items.length)}
              {reviews.length > 0 && tabButton('reviews', L('طلبات تعديل', 'Change requests'), reviews.length)}
            </div>

            {cur === 'ready' && (
              <>
                <p className="muted small">
                  {L(
                    'قرارك نهائي وبيتحسب على طول، والمدير يقدر يطلب تعديل بعد كده. لحد ما يتقرر، اليوم من غير خصم ولا نقطة.',
                    'Your decision is final at once; the manager can ask for a change afterwards. Until it is decided the day has no deduction and no point.'
                  )}
                </p>
                {data.items.length === 0
                  ? <div className="notice" role="status">✓ {L('مفيش أيام مستنية قرارك.', 'No days are waiting for your decision.')}</div>
                  : <>{renderBulk()}{data.items.map(renderItem)}</>}
              </>
            )}

            {cur === 'reviews' && (
              <>
                <p className="muted small">{L('القرار الحالي ساري لحد ما ترد على الطلب.', 'The current decision stays valid until you answer.')}</p>
                {reviews.map(renderReview)}
              </>
            )}
          </section>

          {data.recent.length > 0 && (
            <section className="card">
              <h2>{L('آخر القرارات', 'Latest decisions')}</h2>
              {data.recent.map(renderRecent)}
            </section>
          )}
        </>
      ) : (
        <section className="card">
          <div className="or-kinds" role="tablist">
            {tabButton('decided', L('قرارات المالك', "The owner's decisions"), 0)}
            {tabButton('open', L('لسه متقررش', 'Not decided yet'), data.items.length, true)}
          </div>

          {cur === 'decided' && (
            <>
              <p className="muted small">{L('لو شايف قرار محتاج تعديل، اطلب تعديل بسبب. القرار ساري لحد ما المالك يرد.', 'If a decision needs a change, ask for it with a reason. It stays valid until the owner answers.')}</p>
              {data.recent.length === 0
                ? <div className="notice" role="status">{L('مفيش قرارات لفريقك لسه.', 'No decisions about your team yet.')}</div>
                : data.recent.map(renderRecent)}
            </>
          )}

          {cur === 'open' && (
            <>
              <p className="muted small">{L('رأيك هنا اختياري. المالك مش مستنيه وممكن يقرر قبل ما ترد.', 'Your opinion is optional. The owner does not wait for it and may decide before you answer.')}</p>
              {data.items.length === 0
                ? <div className="notice" role="status">✓ {L('مفيش أيام مستنية.', 'Nothing is waiting.')}</div>
                : data.items.map(renderItem)}
            </>
          )}
        </section>
      )}
    </div>
  );
}