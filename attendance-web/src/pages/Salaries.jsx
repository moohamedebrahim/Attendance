import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';

// Owner: set the base salary of each employee
export default function Salaries() {
  const { t } = useI18n();
  const [users, setUsers] = useState(null);
  const [values, setValues] = useState({});
  const [savedId, setSavedId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/users').then((d) => {
      const list = d.users.filter((u) => u.role === 'employee');
      setUsers(list);
      setValues(Object.fromEntries(list.map((u) => [u.id, String(u.baseSalary || 0)])));
    }).catch((e) => setError(e.message));
  }, []);

  async function save(u) {
    setError(''); setSavedId('');
    try {
      await api.patch(`/users/${u.id}`, { baseSalary: Number(values[u.id]) });
      setSavedId(u.id);
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <section className="card">
      <h2>{t('sl.title')}</h2>
      {error && <div className="error" role="alert">{error}</div>}
      {users && users.map((u) => (
        <div key={u.id} className="line">
          <div>{u.name}<div className="muted small"><bdi>{u.email}</bdi></div></div>
          <div className="salary-edit">
            <input type="number" min="0" step="1" aria-label={t('sl.salary')} value={values[u.id] ?? ''} onChange={(e) => { setSavedId(''); setValues({ ...values, [u.id]: e.target.value }); }} />
            <button className="btn small" onClick={() => save(u)}>{t('sl.save')}</button>
            {savedId === u.id && <span className="ok-text small">{t('sl.saved')}</span>}
          </div>
        </div>
      ))}
    </section>
  );
}