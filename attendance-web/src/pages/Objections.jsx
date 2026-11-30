import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { localizeError } from '../lib/errors.js';
import { fmtMin } from '../lib/duration.js';
import '../styles-obj.css';
import '../styles-rw.css';

const LRI = '\u2066';
const FSI = '\u2068';
const PDI = '\u2069';

const dmy = (key) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : key || '';
};

const timeOf = (iso, locale) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
};

const initial = (name) => (name || '?').trim().charAt(0).toUpperCase();

// Deduction objections. The owner opens it with path "/objections", a manager with "/objections/team".
export default function Objections({ path = '/objections', isOwner }) {
  const { locale, lang } = useI18n();
  const L = (ar, en) => (lang === 'ar' ? ar : en);
  const [items, setItems] = useState(null);
  const [tab, setTab] = useState('mine');
  const [notes, setNotes] = useState({});
  const [busy, setBusy] = useState('');
  const [panel, setPanel] = useState(null); // id of the objection whose rejection panel is open
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');

  const load = useCallback(() => {
    api.get(path).then((d) => setItems(d.objections)).catch((e) => setError(localizeError(e.message)));
  }, [path]);
  useEffect(load, [load]);

  const all = items || [];
  // What waits for me: the owner decides any open one, a manager only those at the manager stage
  const mineList = all.filter((o) => (isOwner ? o.status === 'pending_manager' || o.status === 'pending_owner' : o.status === 'pending_manager'));
  const ownerList = all.filter((o) => o.status === 'pending_owner');
  const doneList = all.filter((o) => ['approved', 'rejected', 'cancelled'].includes(o.status));

  const tabs = isOwner
    ? [['mine', L('مستنية قرارك', 'Waiting for you'), mineList.length], ['done', L('اتقرر فيها', 'Decided'), doneList.length]]
    : [
        ['mine', L('مستني قراري', 'Waiting for you'), mineList.length],
        ['owner', L('عند المالك', 'With the owner'), ownerList.length],
        ['done', L('اتقرر فيها', 'Decided'), doneList.length],
      ];
  const shown = tab === 'mine' ? mineList : tab === 'owner' ? ownerList : doneList;

  async function decide(o, decision) {
    const note = (notes[o.id] || '').trim();
    setError('');
    setOk('');
    if (decision === 'rejected') {
      if (note.length < 3) {
        setError(L('اكتب رد للموظف قبل ما ترفض.', 'Write a note for the employee before rejecting.'));
        return;
      }
    }
    setBusy(o.id);
    try {
      await api.post(`/objections/${o.id}/decision`, { decision, note });
      setNotes((n) => ({ ...n, [o.id]: '' }));
      setPanel(null);
      setOk(
        decision === 'rejected'
          ? L('تم رفض الاعتراض.', 'Objection rejected.')
          : isOwner
            ? L('تم قبول الاعتراض وإلغاء الخصم.', 'Objection accepted, deduction cancelled.')
            : L('تم إرسال الاعتراض للمالك.', 'Sent to the owner.')
      );
      load();
    } catch (e) {
      setError(localizeError(e.message));
    } finally {
      setBusy('');
    }
  }

  function dayType(o) {
    if (o.attendanceStatus === 'absent') return L('غياب', 'Absent');
    if (o.attendanceStatus === 'very_late') return L(`تأخير كبير ${fmtMin(o.lateMinutes, 'ar')}`, `Very late, ${fmtMin(o.lateMinutes, 'en')}`);
    if (o.attendanceStatus === 'late') return L(`تأخير ${fmtMin(o.lateMinutes, 'ar')}`, `Late, ${fmtMin(o.lateMinutes, 'en')}`);
    return L('خصم نقاط', 'Points deduction');
  }

  function pillOf(o) {
    if (o.status === 'pending_manager') return isOwner ? ['warn', L('عند المدير', 'With the manager')] : ['warn', L('مستني قرارك', 'Waiting for you')];
    if (o.status === 'pending_owner') return isOwner ? ['warn', L('مستني قرارك', 'Waiting for you')] : ['grey', L('عند المالك', 'With the owner')];
    if (o.status === 'approved') return ['ok', L('اتقبل', 'Accepted')];
    if (o.status === 'rejected') return ['bad', L('اترفض', 'Rejected')];
    return ['grey', L('اتلغى', 'Cancelled')];
  }

  function empty() {
    if (!items) return null;
    if (tab === 'mine') {
      return (
        <div className="ob-empty">
          <div className="ob-empty-icon">✓</div>
          <strong>{L('مفيش اعتراضات مستنية قرارك', 'No objections are waiting for you')}</strong>
          <p className="muted small">
            {L('لما موظف يعترض على خصم يوم، هيظهر هنا ويوصلك إشعار.', 'When an employee objects to a deduction it shows up here.')}
          </p>
          {!isOwner && ownerList.length > 0 && (
            <button type="button" className="btn small secondary" onClick={() => setTab('owner')}>
              {L(`${ownerList.length} اعتراض عند المالك`, `${ownerList.length} with the owner`)}
            </button>
          )}
        </div>
      );
    }
    if (tab === 'owner') return <p className="muted ob-empty">{L('مفيش اعتراضات عند المالك دلوقتي.', 'Nothing is with the owner right now.')}</p>;
    return <p className="muted ob-empty">{L('لسه مفيش اعتراضات اتقرر فيها.', 'No decided objections yet.')}</p>;
  }

  return (
    <div className="stack">
      {error && <div className="error" role="alert">{error}</div>}
      {ok && <div className="notice" role="status">{ok}</div>}

      <div className="ob-tabs" role="tablist">
        {tabs.map(([key, label, n]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={`ob-tab${tab === key ? ' on' : ''}`} onClick={() => setTab(key)}>
            {label}
            <span className="ob-count">{n}</span>
          </button>
        ))}
      </div>

      {shown.length === 0 && empty()}

      {shown.map((o) => {
        const [pc, pt] = pillOf(o);
        const name = o.user ? o.user.name : '';
        const waiting = tab === 'mine';
        return (
          <section key={o.id} className="card ob-card">
            <div className="ob-head">
              <div className="ob-av" aria-hidden="true">{initial(name)}</div>
              <div className="ob-who">
                <strong><bdi>{name}</bdi></strong>
                <div className="muted small">{LRI}{dmy(o.date)}{PDI}</div>
              </div>
              <span className={`pill ${pc}`}>{pt}</span>
            </div>

            <div className="ob-day">
              <span className="ob-type">{dayType(o)}</span>
              <span className="ob-amount">{L('الخصم', 'Deduction')}: <b>{LRI}{o.deduction}{PDI}</b></span>
            </div>

            <div className="ob-chips">
              {o.shiftStart && <span className="ob-chip">{L('ميعاد الشغل', 'Shift')} {LRI}{o.shiftStart}{PDI}{o.shiftEnd ? ` - ${LRI}${o.shiftEnd}${PDI}` : ''}</span>}
              <span className="ob-chip">
                {o.checkIn ? <>{L('حضر الساعة', 'Checked in')} {LRI}{timeOf(o.checkIn, locale)}{PDI}</> : L('مفيش حضور مسجل', 'No check-in')}
              </span>
              {o.permission && <span className="ob-chip good">{L('كان معاه إذن', 'Had a permission')} {LRI}{o.permission.from}-{o.permission.to}{PDI}</span>}
            </div>

            <div className="ob-reason">
              <div className="ob-label">{L('سبب الموظف', "Employee's reason")}</div>
              <p>{FSI}{o.reason}{PDI}</p>
            </div>

            {o.managerNote && o.status !== 'pending_manager' && (
              <div className="ob-reason alt">
                <div className="ob-label">{L('ملاحظة المدير', "Manager's note")}</div>
                <p>{FSI}{o.managerNote}{PDI}</p>
              </div>
            )}
            {o.decisionNote && o.decisionNote !== o.managerNote && (
              <div className="ob-reason alt">
                <div className="ob-label">{L('رد القرار', 'Decision note')}</div>
                <p>{FSI}{o.decisionNote}{PDI}</p>
              </div>
            )}

            {waiting && panel !== o.id && (
              <div className="ob-decide">
                <label className="ob-label" htmlFor={`n-${o.id}`}>{L('رد للموظف (اختياري)', 'Note to the employee (optional)')}</label>
                <input id={`n-${o.id}`} value={notes[o.id] || ''} maxLength={300} onChange={(e) => setNotes((n) => ({ ...n, [o.id]: e.target.value }))} />
                <p className="muted small ob-help">
                  {isOwner
                    ? L('القبول بيلغي الخصم من التقارير والمرتب. الرفض نهائي.', 'Accepting cancels the deduction. Rejecting is final.')
                    : L('الرفض نهائي وبيتنفذ فورًا. القبول بيبعت الاعتراض للمالك وهو اللي بيقرر.', 'Rejecting is final. Accepting sends it to the owner, who decides.')}
                </p>
                <div className="actions">
                  <button type="button" className="btn small ok" disabled={busy === o.id} onClick={() => decide(o, 'approved')}>
                    {isOwner ? L('قبول وإلغاء الخصم', 'Accept & cancel deduction') : L('قبول وإرسال للمالك', 'Accept & send to owner')}
                  </button>
                  <button type="button" className="btn small secondary" disabled={busy === o.id} onClick={() => { setError(''); setPanel(o.id); }}>
                    {L('رفض الاعتراض', 'Reject')}
                  </button>
                </div>
              </div>
            )}

            {waiting && panel === o.id && (
              <div className="rw-panel">
                <p className="small">{L('رفض الاعتراض نهائي والخصم هيفضل زي ما هو. الموظف هيشوف ردك.', 'Rejecting is final and the deduction stays. The employee will see your note.')}</p>
                <label htmlFor={`r-${o.id}`}>{L('سبب الرفض (مطلوب)', 'Reason (required)')}</label>
                <textarea id={`r-${o.id}`} dir="auto" maxLength={300} value={notes[o.id] || ''} onChange={(e) => setNotes((n) => ({ ...n, [o.id]: e.target.value }))} autoFocus />
                <div className="actions">
                  <button type="button" className="btn small danger" disabled={busy === o.id || (notes[o.id] || '').trim().length < 3} onClick={() => decide(o, 'rejected')}>
                    {L('تأكيد الرفض', 'Confirm the rejection')}
                  </button>
                  <button type="button" className="btn small secondary" disabled={busy === o.id} onClick={() => setPanel(null)}>{L('رجوع', 'Back')}</button>
                </div>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}