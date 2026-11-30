import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { localizeError } from '../lib/errors.js';
import { dayLabel } from '../lib/month.js';
import '../styles-or.css';
import '../styles-mg.css';

const TODAY_CLS = { on_time: 'ok', late: 'warn', very_late: 'bad' };
// Same levels as the commitment levels of the rules (good from 90, average from 85)
const levelOf = (pct) => (pct >= 90 ? 'good' : pct >= 85 ? 'average' : 'poor');

function Tile({ label, value }) {
  return (
    <div className="card tile">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

// Everything about one department manager: his team, the requests waiting for him, the opinions he gave.
// "Open his file" opens him as an employee (his own attendance, profile and settings).
export default function OwnerManager({ id, onBack, onOpenEmployee }) {
  const { t, lang, locale } = useI18n();
  const L = (ar, en) => (lang === 'ar' ? ar : en);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('team');

  useEffect(() => {
    setData(null);
    setError('');
    api.get(`/managers/${id}`).then(setData).catch((e) => setError(localizeError(e.message) || L('تعذر تحميل بيانات المدير.', 'Could not load the manager.')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (error) return <p className="error" role="alert">{error}</p>;
  if (!data) return <p className="muted">{t('common.loading')}</p>;

  const { manager, department, summary, today, waiting, members, opinions } = data;
  const atManager = waiting.leaves + waiting.permissions + waiting.objections;
  const date = (d) => `\u2066${dayLabel(d, locale, { year: 'numeric', month: 'numeric', day: 'numeric' })}\u2069`;
  const todayText = (s) => (s ? t(`status.${s}`) : L('لسه', 'Not yet'));

  const tabs = [
    ['team', L('الفريق', 'Team'), members.length],
    ['requests', L('الطلبات', 'Requests'), atManager + waiting.atOwner],
    ['opinions', L('آراؤه', 'His opinions'), opinions.length],
  ];

  return (
    <div className="stack">
      <section className="card">
        <button className="btn small secondary" type="button" onClick={onBack}>← {L('رجوع للمدراء', 'Back to managers')}</button>
        <h2 className="mg-title">
          <bdi>{manager.name}</bdi> <span className="pill ok"><bdi>{department.name}</bdi></span>
          {!manager.isActive && <span className="pill bad"> {L('موقوف', 'disabled')}</span>}
        </h2>
        <p className="muted small"><bdi>{manager.email}</bdi>{manager.phone && <> · <bdi>{manager.phone}</bdi></>}</p>
        <button className="btn small" type="button" onClick={() => onOpenEmployee(manager.id)}>
          {L('ملف المدير نفسه (حضوره وبياناته)', "The manager's own file (attendance and details)")}
        </button>
      </section>

      <div className="tiles">
        <Tile label={L('موظفين القسم', 'Team members')} value={members.length} />
        <Tile label={L('حاضر النهارده', 'Present today')} value={today.present} />
        <Tile label={L('متأخر النهارده', 'Late today')} value={today.late} />
        <Tile label={L('التزام الشهر', 'Commitment')} value={`${summary.commitment}%`} />
        <Tile label={L('طلبات عند المدير', 'Waiting for the manager')} value={atManager} />
        <Tile label={L('اعتراضات مستنية قرارك', 'Objections waiting for you')} value={waiting.atOwner} />
      </div>

      <div className="or-kinds" role="tablist">
        {tabs.map(([key, label, n]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={`or-kind${tab === key ? ' on' : ''}`} onClick={() => setTab(key)}>
            {label} <span className={`or-n${n ? '' : ' grey'}`}>{n}</span>
          </button>
        ))}
      </div>

      {tab === 'team' && (
        <section className="card">
          <h2>{L('موظفين القسم', 'Department employees')}</h2>
          {members.length === 0 && <p className="muted">{L('مفيش موظفين في القسم.', 'No employees in this department.')}</p>}
          {members.map((m) => (
            <button key={m.id} type="button" className="mg-emp" onClick={() => onOpenEmployee(m.id)}>
              <div className="mg-top">
                <strong><bdi>{m.name}</bdi></strong>
                <span className={`pill ${TODAY_CLS[m.today] || 'grey'}`}>{todayText(m.today)}</span>
              </div>
              <div className="mg-commit">
                <div className="mg-meter" aria-hidden="true"><i className={`lv-${levelOf(m.commitment)}`} style={{ width: `${Math.max(0, Math.min(100, m.commitment))}%` }} /></div>
                <strong><bdi>{m.commitment}%</bdi></strong>
              </div>
              <div className="muted small">
                {L('تأخير', 'Lates')} <bdi>{m.lates}</bdi> · {L('غياب', 'Absences')} <bdi>{m.absents}</bdi>
                {m.pendingDays > 0 && <> · <span className="mg-pend">{L('مستني قرار', 'Pending')} <bdi>{m.pendingDays}</bdi></span></>}
              </div>
            </button>
          ))}
          {members.length > 0 && <p className="muted small">{L('دوس على أي موظف تفتح ملفه.', 'Tap an employee to open his file.')}</p>}
        </section>
      )}

      {tab === 'requests' && (
        <>
          <section className="card">
            <h2>{L('مستنية المدير', 'Waiting for the manager')}</h2>
            <p className="muted small">{L('طلبات موظفين القسم لحد ما المدير يرد عليها.', "The team's requests until the manager answers them.")}</p>
            {atManager === 0 && <p className="muted">{L('مفيش طلبات مستنية.', 'Nothing is waiting.')}</p>}
            {[['leaves', L('إجازات', 'Leaves')], ['permissions', L('أذونات', 'Permissions')], ['objections', L('اعتراضات', 'Objections')]].map(([key, label]) => (
              <div className="line" key={key}>
                <span>{label}</span>
                <span className={`pill ${waiting[key] > 0 ? 'warn' : 'grey'}`}><bdi>{waiting[key]}</bdi></span>
              </div>
            ))}
          </section>
          <section className="card">
            <h2>{L('مستنية قرارك أنت', 'Waiting for you')}</h2>
            <p className="muted small">{L('اعتراضات في القسم وصلت لك أنت (مش عند المدير).', 'Objections of this department that reached you (not with the manager).')}</p>
            <div className="line">
              <span>{L('اعتراضات', 'Objections')}</span>
              <span className={`pill ${waiting.atOwner > 0 ? 'warn' : 'grey'}`}><bdi>{waiting.atOwner}</bdi></span>
            </div>
          </section>
        </>
      )}

      {tab === 'opinions' && (
        <section className="card">
          <h2>{L('آخر آراء المدير في أيام التأخير والغياب', "The manager's latest opinions")}</h2>
          {opinions.length === 0 && <p className="muted">{L('لسه ما أبدى رأي.', 'No opinions yet.')}</p>}
          {opinions.map((o, i) => (
            <div className="mg-op" key={i}>
              <div>
                <div><bdi>{o.name}</bdi> · {date(o.date)}</div>
                <div className="muted small">
                  {o.kind === 'absent' ? L('غياب', 'Absent') : L('تأخير كبير', 'Very late')} · {L('رأيه', 'his opinion')} <bdi>{o.amount} {L('ج', 'EGP')}</bdi>
                  {o.note ? <> — <bdi>{o.note}</bdi></> : null}
                </div>
              </div>
              <span className={`pill ${o.decided ? 'ok' : 'warn'}`}>
                {o.decided ? L(`قرارك ${o.finalAmount} ج`, `Final ${o.finalAmount} EGP`) : L('مستني قرارك', 'Waiting for you')}
              </span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}