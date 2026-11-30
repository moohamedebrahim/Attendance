import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import { localizeError } from '../lib/errors.js';
import '../styles-dp.css';

// Owner: the departments, who manages each one, a new department, and deleting an empty one.
// Changing a manager asks for a confirmation first, because it changes what that person can see and do.
export default function Departments({ onOpenManager }) {
  const { t, lang } = useI18n();
  const L = (ar, en) => (lang === 'ar' ? ar : en);
  const [departments, setDepartments] = useState([]);
  const [employees, setEmployees] = useState([]); // active employees, for the manager dropdown
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [managerId, setManagerId] = useState('');
  const [open, setOpen] = useState(false); // the new department form
  const [pick, setPick] = useState({}); // departmentId -> the manager picked and waiting for a confirmation
  const [delFor, setDelFor] = useState(''); // the department whose delete confirmation is open

  async function load() {
    try {
      const [d, u] = await Promise.all([api.get('/departments'), api.get('/users')]);
      setDepartments(d.departments);
      setEmployees(u.users.filter((x) => x.role === 'employee' && x.isActive));
    } catch (err) {
      setError(localizeError(err.message));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function run(fn, okMsg) {
    setError('');
    setOk('');
    setBusy(true);
    try {
      await fn();
      if (okMsg) setOk(okMsg);
      await load();
      return true;
    } catch (err) {
      setError(localizeError(err.message));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleCreate(e) {
    e.preventDefault();
    if (name.trim().length < 2) return setError(L('اكتب اسم القسم (حرفين على الأقل).', 'Write the department name (2 characters at least).'));
    const body = { name: name.trim() };
    if (managerId) body.managerId = managerId;
    const done = await run(() => api.post('/departments', body), L('اتضاف القسم.', 'The department was added.'));
    if (done) {
      setName('');
      setManagerId('');
      setOpen(false);
    }
    return undefined;
  }

  async function confirmManager(d) {
    const value = pick[d.id] === undefined ? '' : pick[d.id];
    const done = await run(
      () => api.patch(`/departments/${d.id}`, { managerId: value || null }),
      value ? L('اتغيّر مدير القسم.', 'The manager was changed.') : L('اتشال مدير القسم.', 'The manager was removed.')
    );
    if (done) {
      const c = { ...pick };
      delete c[d.id];
      setPick(c);
    }
  }

  async function removeDept(d) {
    const done = await run(() => api.del(`/departments/${d.id}`), L('اتمسح القسم.', 'The department was deleted.'));
    if (done) setDelFor('');
  }

  const nameOf = (id) => {
    const u = employees.find((x) => x.id === id);
    return u ? u.name : '';
  };
  const sorted = [...departments].sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const noManager = departments.filter((d) => !d.manager).length;
  const optionText = (u) => `${u.name}${u.managerOf ? ` — ${L('مدير', 'manager of')} ${u.managerOf}` : ''}`;

  return (
    <div className="stack">
      {error && <div className="error" role="alert">{error}</div>}
      {ok && <div className="notice" role="status">{ok}</div>}

      <section className="card">
        <div className="dp-head">
          <h2>{t('dep.all')}</h2>
          <button type="button" className="btn small" onClick={() => { setOpen(!open); setOk(''); }}>{open ? L('إلغاء', 'Cancel') : `+ ${t('dep.add')}`}</button>
        </div>
        {!loading && departments.length > 0 && (
          <p className="muted small dp-count">
            <bdi>{departments.length}</bdi> {L('قسم', 'departments')}
            {noManager > 0 && <> · <span className="dp-warn"><bdi>{noManager}</bdi> {L('من غير مدير', 'without a manager')}</span></>}
          </p>
        )}

        {open && (
          <form className="dp-panel" onSubmit={handleCreate}>
            <label htmlFor="dn">{t('dep.name')}</label>
            <input id="dn" value={name} onChange={(e) => setName(e.target.value)} required autoFocus maxLength={60} />
            <label htmlFor="dm">{t('dep.managerOpt')}</label>
            <select id="dm" value={managerId} onChange={(e) => setManagerId(e.target.value)}>
              <option value="">{t('dep.noManagerYet')}</option>
              {employees.map((u) => <option key={u.id} value={u.id}>{optionText(u)}</option>)}
            </select>
            <div className="actions">
              <button className="btn small" type="submit" disabled={busy}>{t('dep.create')}</button>
              <button className="btn small secondary" type="button" onClick={() => setOpen(false)}>{L('إلغاء', 'Cancel')}</button>
            </div>
          </form>
        )}

        {loading && <p className="muted">{t('common.loading')}</p>}
        {!loading && departments.length === 0 && <p className="muted">{t('dep.none')}</p>}

        {sorted.map((d) => {
          const current = d.manager ? d.manager.id : '';
          const picked = pick[d.id] === undefined ? current : pick[d.id];
          const changed = picked !== current;
          const managerName = d.manager ? (d.manager.name || nameOf(d.manager.id)) : '';
          const disabledCount = d.disabledCount || 0;
          const total = d.memberCount + disabledCount;
          const canDelete = d.canDelete === undefined ? total === 0 : d.canDelete;
          return (
            <div className="dp-item" key={d.id}>
              <div className="dp-top">
                <div>
                  <strong><bdi>{d.name}</bdi></strong>
                  <div className="muted small">
                    {t('dep.people', { n: d.memberCount })}
                    {disabledCount > 0 && <> · <bdi>{disabledCount}</bdi> {L('موقوف', 'disabled')}</>}
                  </div>
                </div>
                {d.manager
                  ? <span className="pill ok">{L('المدير', 'Manager')} <bdi>{managerName}</bdi></span>
                  : <span className="pill warn">{L('من غير مدير', 'No manager')}</span>}
              </div>

              <label htmlFor={`m-${d.id}`}>{t('dep.manager')}</label>
              <select
                id={`m-${d.id}`}
                value={picked}
                disabled={busy}
                onChange={(e) => setPick({ ...pick, [d.id]: e.target.value })}
              >
                <option value="">{t('dep.noManager')}</option>
                {employees.map((u) => <option key={u.id} value={u.id}>{optionText(u)}</option>)}
              </select>

              {changed && (
                <div className="dp-confirm" role="alertdialog" aria-label={L('تأكيد تغيير المدير', 'Confirm the manager change')}>
                  <p>
                    {picked
                      ? L(`هتخلّي ${nameOf(picked)} مدير قسم ${d.name}${d.manager ? ` بدل ${managerName}` : ''}؟`, `Make ${nameOf(picked)} the manager of ${d.name}${d.manager ? ` instead of ${managerName}` : ''}?`)
                      : L(`هتشيل ${managerName} من إدارة قسم ${d.name}؟`, `Remove ${managerName} as the manager of ${d.name}?`)}
                  </p>
                  <p className="muted small">{L('ده بيغيّر الصلاحيات والطلبات اللي بتوصل له.', 'This changes his permissions and the requests that reach him.')}</p>
                  <div className="actions">
                    <button type="button" className="btn small ok" disabled={busy} onClick={() => confirmManager(d)}>{L('تأكيد التغيير', 'Confirm')}</button>
                    <button type="button" className="btn small secondary" disabled={busy} onClick={() => { const c = { ...pick }; delete c[d.id]; setPick(c); }}>{L('رجوع', 'Back')}</button>
                  </div>
                </div>
              )}

              {!changed && (
                <div className="dp-foot">
                  <div className="actions">
                    {d.manager && onOpenManager && (
                      <button type="button" className="btn small secondary" onClick={() => onOpenManager(d.manager.id)}>{L('صفحة المدير', "The manager's page")}</button>
                    )}
                    {canDelete && delFor !== d.id && (
                      <button type="button" className="btn small danger" disabled={busy} onClick={() => setDelFor(d.id)}>{L('مسح القسم', 'Delete the department')}</button>
                    )}
                  </div>
                  {!canDelete && (
                    <p className="muted small">
                      {L(`مش ينفع تمسح القسم: فيه ${total} موظف${disabledCount > 0 ? ` (${disabledCount} منهم موقوف)` : ''}. انقلهم لقسم تاني الأول من صفحة الموظف.`, `Cannot delete: ${total} employee(s) are in it${disabledCount > 0 ? ` (${disabledCount} disabled)` : ''}. Move them to another department first, from the employee page.`)}
                    </p>
                  )}
                </div>
              )}

              {canDelete && delFor === d.id && (
                <div className="dp-confirm dp-danger" role="alertdialog" aria-label={L('تأكيد مسح القسم', 'Confirm deleting the department')}>
                  <p>{L(`هتمسح قسم ${d.name} نهائيًا؟ القسم فاضي ومفيش فيه حد.`, `Delete the department ${d.name} for good? It is empty.`)}</p>
                  <div className="actions">
                    <button type="button" className="btn small danger" disabled={busy} onClick={() => removeDept(d)}>{L('أيوه، امسح القسم', 'Yes, delete')}</button>
                    <button type="button" className="btn small secondary" disabled={busy} onClick={() => setDelFor('')}>{L('رجوع', 'Back')}</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}