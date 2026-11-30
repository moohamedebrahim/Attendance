import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import ResetPassword from '../components/ResetPassword.jsx';
import Profile from './Profile.jsx';
import EmployeeNotes from '../components/EmployeeNotes.jsx';
import WarningLog from '../components/WarningLog.jsx';
import { formatTime } from '../lib/month.js';
import '../styles-mgr.css';

const CLS = { on_time: 'ok', late: 'warn', very_late: 'bad' };
const SEARCH_FROM = 8; // the search box appears when the team is bigger than this

export default function Team() {
  const { t, lang } = useI18n();
  const ar = lang === 'ar';
  const L = (a, e) => (ar ? a : e);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null); // the member whose file is open
  const [q, setQ] = useState('');

  useEffect(() => {
    api.get('/team').then(setData).catch((err) => setError(err.message));
  }, []);

  // The pill that tells where this person is today
  function pill(m) {
    if (m.state === 'in') return <span className={`pill ${CLS[m.today] || 'grey'}`}>{t(`status.${m.today}`)}</span>;
    if (m.state === 'leave') return <span className="pill grey">{L('في إجازة', 'On leave')}</span>;
    if (m.state === 'off') return <span className="pill grey">{L('يوم إجازة', 'Day off')}</span>;
    if (m.state === 'notin') return <span className="pill warn">{L('لسه ماجاش', 'Not in yet')}</span>;
    return <span className="pill grey">{L('ميعاده', 'Shift')} <bdi>{m.shiftStart}</bdi></span>;
  }

  const members = data ? data.members : [];
  const count = (f) => members.filter(f).length;
  const inCount = count((m) => m.state === 'in');
  const lateCount = count((m) => m.state === 'in' && m.today !== 'on_time');
  const notInCount = count((m) => m.state === 'notin');
  const leaveCount = count((m) => m.state === 'leave');

  const needle = q.trim().toLowerCase();
  const shown = needle
    ? members.filter((m) => `${m.name} ${m.email}`.toLowerCase().includes(needle))
    : members;

  return (
    <div className="stack">
      {error && <div className="error" role="alert">{error}</div>}
      {!data && !error && <p className="muted">{t('common.loading')}</p>}

      {data && (
        <section className="card">
          <h2>{t('tm.title', { dept: data.department.name })} · {t('tm.today')}</h2>
          {members.length === 0 && <p className="muted">{t('tm.empty')}</p>}

          {members.length > 0 && (
            <div className="tm-sum">
              <span><b>{inCount}</b>{L('سجّلوا حضور', 'Checked in')}</span>
              <span><b>{lateCount}</b>{L('متأخرين', 'Late')}</span>
              <span><b>{notInCount}</b>{L('لسه ماجوش', 'Not in yet')}</span>
              <span><b>{leaveCount}</b>{L('في إجازة', 'On leave')}</span>
            </div>
          )}

          {members.length > SEARCH_FROM && (
            <input
              type="search"
              className="tm-search"
              value={q}
              placeholder={L('ابحث بالاسم أو الإيميل', 'Search by name or email')}
              onChange={(e) => setQ(e.target.value)}
            />
          )}
          {needle && shown.length === 0 && <p className="muted">{L('مفيش نتيجة.', 'No match.')}</p>}

          {shown.map((m) => {
            const open = openId === m.id;
            const first = Array.from(m.name || '?')[0];
            return (
              <div className="tm-row" key={m.id}>
                <div className="tm-head">
                  <span className="tm-avatar" aria-hidden="true">{first}</span>
                  <div className="tm-main">
                    <div className="tm-name">
                      <strong>{`\u2068${m.name}\u2069`}</strong>
                      {pill(m)}
                    </div>
                    <div className="muted small">
                      <bdi>{m.email}</bdi> · <bdi>{m.shiftStart}–{m.shiftEnd}</bdi>
                    </div>
                  </div>
                  {m.checkIn && (
                    <span className="tm-time">
                      {L('حضر', 'In')} <bdi>{formatTime(m.checkIn)}</bdi>
                      {m.checkedOut && <> · {t('tm.checkedOut')}</>}
                    </span>
                  )}
                  <button className="btn small secondary" type="button" aria-expanded={open} onClick={() => setOpenId(open ? null : m.id)}>
                    {open ? L('إخفاء الملف', 'Hide the file') : L('ملف الموظف', "Employee's file")}
                  </button>
                </div>
                {open && (
                  <div className="tm-open">
                    <Profile userId={m.id} />
                    <EmployeeNotes userId={m.id} />
                    <WarningLog userId={m.id} />
                    <ResetPassword userId={m.id} />
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}