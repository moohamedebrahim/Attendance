import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import '../styles-or.css';
import '../styles-st.css';

// rule key -> [Arabic label, English label, unit, Arabic hint, English hint]
const F = {
  graceMinutes: ['دقائق السماح', 'Grace minutes', 'min', 'التأخير لحد الرقم ده بيتحسب في الميعاد.', 'Arriving up to this late still counts as on time.'],
  absentAfterMinutes: ['حد التأخير الكبير', 'Very late limit', 'min', 'بعد الحد ده التأخير بيتحسب "تأخير كبير".', 'Later than this counts as "very late".'],
  lateDeduction: ['خصم التأخير', 'Late deduction', 'egp'],
  veryLateDeduction: ['خصم التأخير الكبير', 'Very late deduction', 'egp'],
  absentDeduction: ['خصم الغياب', 'Absent deduction', 'egp'],
  forgivenessPerMonth: ['تأخيرات مسموحة في الشهر بدون خصم', 'Free lates per month', 'times'],
  earlyBonus: ['بونص الحضور المبكر', 'Early attendance bonus', 'egp'],
  earlyBonusMinutes: ['يعتبر مبكر قبل الوردية بـ', 'Early means before the shift by', 'min'],
  greensPerRed: ['نقاط خضرا تلغي نقطة حمرا', 'Greens that cancel a red', 'pts'],
  greensPerBlack: ['نقاط خضرا تلغي نقطة سودا', 'Greens that cancel a black', 'pts'],
  maxBonus: ['أكبر بونص يطلبه المدير في تقييم واحد', 'Biggest bonus a manager can ask for', 'egp'],
  managerLeaveMaxDays: ['أقصى أيام إجازة يقرر فيها المدير', 'Most leave days a manager decides', 'day'],
  annualLeaveDays: ['أيام الإجازة السنوية الافتراضية', 'Default annual leave days', 'day'],
  overtimeMinMinutes: ['أقل مدة تتحسب', 'Shortest paid overtime', 'min'],
  overtimeMaxHours: ['أقصى ساعات أوفرتايم في اليوم', 'Most overtime hours per day', 'hour'],
  overtimeRatePercent: ['أجر الساعة الإضافية (من الساعة العادية)', 'Overtime pay (of the normal hour)', 'pct'],
};
const KEYS = Object.keys(F);
const OT_KEYS = ['overtimeMinMinutes', 'overtimeMaxHours', 'overtimeRatePercent'];
const LIMIT_KEYS = ['maxBonus', 'managerLeaveMaxDays', 'annualLeaveDays'];
const CARDS = [
  { ar: 'قواعد الحضور والخصم', en: 'Attendance and deduction rules', keys: ['graceMinutes', 'absentAfterMinutes', 'lateDeduction', 'veryLateDeduction', 'absentDeduction', 'forgivenessPerMonth'] },
  { ar: 'الحضور المبكر', en: 'Early attendance', keys: ['earlyBonus', 'earlyBonusMinutes'] },
  { ar: 'النقاط', en: 'Points', keys: ['greensPerRed', 'greensPerBlack'] },
];
const RULES_TAB_KEYS = CARDS.flatMap((c) => c.keys);
const tabOfKey = (k) => (OT_KEYS.includes(k) ? 'general' : LIMIT_KEYS.includes(k) ? 'rewards' : 'rules');

// [feature key, label key, hint key] of the manager permissions
const PERMISSIONS = [
  ['managerCanCorrect', 'mp.correct', 'mp.correctHint'],
  ['managerCanAskBonus', 'mp.bonus', 'mp.bonusHint'],
  ['managerCanDecideLeaves', 'mp.leaves', 'mp.leavesHint'],
  ['managerCanDecidePermissions', 'mp.permissions', 'mp.permissionsHint'],
  ['managerCanAdjust', 'mp.adjust', 'mp.adjustHint'],
];

const toForm = (r) => ({
  ...Object.fromEntries(KEYS.map((k) => [k, String(r[k])])),
  good: String(r.commitmentLevels.good),
  average: String(r.commitmentLevels.average),
  tiers: r.commitmentBonuses.map((x) => ({ min: String(x.min), amount: String(x.amount) })),
});
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// An on/off switch with a label, a short explanation and the word "on" / "off"
function Switch({ checked, onChange, label, hint, on, off }) {
  return (
    <div className="switch-row">
      <div className="switch-text">
        <strong>{label}</strong>
        {hint && <p className="muted small">{hint}</p>}
      </div>
      <div className="sw-side">
        <label className="toggle">
          <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
          <span className="track" />
        </label>
        <span className={`sw-state${checked ? ' on' : ''}`}>{checked ? on : off}</span>
      </div>
    </div>
  );
}

// A number box with its unit inside it
function Num({ id, label, hint, unit, value, onChange }) {
  return (
    <div className="st-field">
      <label htmlFor={id}>{label}</label>
      <div className="st-input">
        <input id={id} type="number" min="0" step="1" value={value} onChange={onChange} />
        <span className="st-unit">{unit}</span>
      </div>
      {hint && <p className="muted small">{hint}</p>}
    </div>
  );
}

export default function Settings() {
  const { t, lang, setLang } = useI18n();
  const L = (a, e) => (lang === 'ar' ? a : e);
  const unitOf = (u) => ({
    min: L('دقيقة', 'min'),
    egp: t('ot.cur'),
    day: L('يوم', 'days'),
    hour: L('ساعة', 'h'),
    pct: '%',
    times: L('مرة', 'times'),
    pts: L('نقطة', 'pts'),
  }[u]);

  const [tab, setTab] = useState('general');
  const [net, setNet] = useState(null); // { enabled, text, yourIp }
  const [netOrig, setNetOrig] = useState(null);
  const [feat, setFeat] = useState(null);
  const [featOrig, setFeatOrig] = useState(null);
  const [form, setForm] = useState(null);
  const [formOrig, setFormOrig] = useState(null);
  const [warn, setWarn] = useState(null); // { notice, warning } as text: the absence ratios of the notice and the warning
  const [warnOrig, setWarnOrig] = useState(null);
  const [defaults, setDefaults] = useState(null);
  const [advOpen, setAdvOpen] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    api.get('/settings/network')
      .then((d) => { const n = { enabled: d.enabled, text: d.allowed.join('\n'), yourIp: d.yourIp }; setNet(n); setNetOrig(n); })
      .catch((err) => setError(err.message));
    api.get('/settings/rules')
      .then((d) => { const f = toForm(d.rules); setForm(f); setFormOrig(f); setDefaults(d.defaults); })
      .catch((err) => setError(err.message));
    api.get('/settings/features')
      .then((d) => { setFeat(d); setFeatOrig(d); })
      .catch((err) => setError(err.message));
    api.get('/warnings/settings')
      .then((d) => { const w = { notice: String(d.notice), warning: String(d.warning) }; setWarn(w); setWarnOrig(w); })
      .catch((err) => setError(err.message));
  }, []);

  const featDirty = Boolean(feat && featOrig && !same(feat, featOrig));
  const netDirty = Boolean(net && netOrig && (net.enabled !== netOrig.enabled || net.text !== netOrig.text));
  const rulesDirty = Boolean(form && formOrig && !same(form, formOrig));
  const warnDirty = Boolean(warn && warnOrig && !same(warn, warnOrig));
  const dirty = featDirty || netDirty || rulesDirty || warnDirty;
  const keysChanged = (keys) => Boolean(form && formOrig && keys.some((k) => form[k] !== formOrig[k]));
  const rewardsChanged = Boolean(form && formOrig && (form.good !== formOrig.good || form.average !== formOrig.average || !same(form.tiers, formOrig.tiers)));
  const tabDirty = {
    general: featDirty || netDirty || keysChanged(OT_KEYS),
    rules: keysChanged(RULES_TAB_KEYS) || warnDirty,
    rewards: keysChanged(LIMIT_KEYS) || rewardsChanged,
  };

  // warn before leaving the browser tab with unsaved changes
  useEffect(() => {
    if (!dirty) return undefined;
    const warnUser = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warnUser);
    return () => window.removeEventListener('beforeunload', warnUser);
  }, [dirty]);

  const edit = () => setSaved(false);
  const setFeature = (key) => (value) => { setFeat({ ...feat, [key]: value }); edit(); };
  const setField = (key) => (e) => { setForm({ ...form, [key]: e.target.value }); edit(); };
  const setWarnField = (key) => (e) => { setWarn({ ...warn, [key]: e.target.value }); edit(); };
  const setTier = (i, key) => (e) => { setForm({ ...form, tiers: form.tiers.map((x, j) => (j === i ? { ...x, [key]: e.target.value } : x)) }); edit(); };
  const addTier = () => { setForm({ ...form, tiers: [...form.tiers, { min: '', amount: '' }] }); edit(); };
  const removeTier = (i) => { setForm({ ...form, tiers: form.tiers.filter((_, j) => j !== i) }); edit(); };
  const restore = () => { setForm(toForm(defaults)); edit(); setError(''); };

  function addMine() {
    const lines = net.text.split('\n').map((s) => s.trim()).filter(Boolean);
    if (!lines.includes(net.yourIp)) lines.push(net.yourIp);
    setNet({ ...net, text: lines.join('\n') });
    edit();
  }

  function undo() {
    setFeat(featOrig);
    setNet(netOrig);
    setForm(formOrig);
    setWarn(warnOrig);
    setError('');
    setSaved(false);
  }

  // Checks the rules form. Returns { rules } or { error, tab }
  function buildRules() {
    const num = (s) => (s.trim() === '' ? NaN : Number(s));
    const rules = {};
    for (const k of KEYS) {
      const n = num(form[k]);
      if (!Number.isInteger(n) || n < 0) return { error: `${L(F[k][0], F[k][1])}: ${t('rl.errNumber')}`, tab: tabOfKey(k) };
      rules[k] = n;
    }
    if (rules.absentAfterMinutes <= rules.graceMinutes) return { error: t('rl.errAbsent'), tab: 'rules' };
    const good = num(form.good);
    const average = num(form.average);
    if (!Number.isInteger(good) || !Number.isInteger(average) || good > 100 || average < 0 || good < average) return { error: t('rl.errLevels'), tab: 'rewards' };
    rules.commitmentLevels = { good, average };
    const tiers = form.tiers.map((x) => ({ min: num(x.min), amount: num(x.amount) }));
    if (tiers.some((x) => !Number.isInteger(x.min) || !Number.isInteger(x.amount) || x.min < 1 || x.min > 100 || x.amount < 0)
      || new Set(tiers.map((x) => x.min)).size !== tiers.length) return { error: t('rl.errTier'), tab: 'rewards' };
    rules.commitmentBonuses = tiers;
    return { rules };
  }

  // Checks the absence ratios. Returns { values } or { error }
  function buildWarn() {
    const num = (s) => (s.trim() === '' ? NaN : Number(s));
    const n = num(warn.notice);
    const w = num(warn.warning);
    const ok = (x) => Number.isInteger(x) && x >= 0 && x <= 100;
    if (!ok(n) || !ok(w)) return { error: L('نسب الغياب لازم تكون أرقام صحيحة من 0 لـ 100.', 'Absence ratios must be whole numbers from 0 to 100.') };
    if (n > 0 && w > 0 && n >= w) return { error: L('نسبة التنبيه لازم تكون أقل من نسبة الإنذار.', 'The notice ratio must be lower than the warning ratio.') };
    return { values: { notice: n, warning: w } };
  }

  // "Save": rule changes first ask for a confirmation
  function save() {
    setError('');
    setSaved(false);
    if (warnDirty) {
      const w = buildWarn();
      if (w.error) { setError(w.error); setTab('rules'); return; }
    }
    if (rulesDirty) {
      const r = buildRules();
      if (r.error) { setError(r.error); setTab(r.tab); return; }
      setConfirm(true);
      return;
    }
    doSave();
  }

  async function doSave() {
    setConfirm(false);
    setBusy(true);
    setError('');
    try {
      if (featDirty) {
        const d = await api.patch('/settings/features', feat);
        setFeat(d); setFeatOrig(d);
      }
      if (netDirty) {
        const allowed = net.text.split('\n').map((s) => s.trim()).filter(Boolean);
        const d = await api.patch('/settings/network', { enabled: net.enabled, allowed });
        const n = { enabled: d.enabled, text: d.allowed.join('\n'), yourIp: d.yourIp };
        setNet(n); setNetOrig(n);
      }
      if (warnDirty) {
        const w = buildWarn();
        if (w.error) throw new Error(w.error);
        const d = await api.patch('/warnings/settings', w.values);
        const next = { notice: String(d.notice), warning: String(d.warning) };
        setWarn(next); setWarnOrig(next);
      }
      if (rulesDirty) {
        const r = buildRules();
        if (r.error) throw new Error(r.error);
        const d = await api.patch('/settings/rules', { rules: r.rules });
        const f = toForm(d.rules);
        setForm(f); setFormOrig(f);
      }
      setSaved(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const tabs = [
    ['general', L('عام', 'General')],
    ['rules', L('الحضور والخصم', 'Attendance and deductions')],
    ['rewards', L('المكافآت والالتزام', 'Rewards and commitment')],
  ];
  const arrow = lang === 'ar' ? '←' : '→';
  const swOn = L('شغّال', 'On');
  const swOff = L('مقفول', 'Off');
  const num = (key) => (
    <Num key={key} id={`r-${key}`} label={L(F[key][0], F[key][1])} hint={F[key][3] ? L(F[key][3], F[key][4]) : ''} unit={unitOf(F[key][2])} value={form[key]} onChange={setField(key)} />
  );

  if (!form && !feat && !net && !error) return <p className="muted">{t('common.loading')}</p>;

  return (
    <div className="stack st">
      <div className="or-kinds" role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={`or-kind${tab === id ? ' on' : ''}`} onClick={() => setTab(id)}>
            {label}
            {tabDirty[id] && <span className="st-dot" title={L('فيه تعديلات لسه ما اتحفظتش', 'Unsaved changes')} />}
          </button>
        ))}
      </div>

      {error && <div className="error" role="alert">{error}</div>}
      {saved && !dirty && <div className="notice" role="status">✓ {L('الإعدادات اتحفظت.', 'Settings saved.')}</div>}

      {tab === 'general' && (
        <>
          <section className="card wide">
            <h2>{t('settings.language')}</h2>
            <p className="muted small">{t('settings.languageHint')}</p>
            <div className="seg" role="group" aria-label={t('settings.language')}>
              <button type="button" className={lang === 'ar' ? 'on' : ''} onClick={() => setLang('ar')} aria-pressed={lang === 'ar'}>العربية</button>
              <button type="button" className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')} aria-pressed={lang === 'en'}>English</button>
            </div>
          </section>

          {feat && (
            <>
              <section className="card wide">
                <h2>{t('ft.title')}</h2>
                <Switch checked={feat.autoCheckout} onChange={setFeature('autoCheckout')} label={t('ft.autoCheckout')} hint={t('ft.autoCheckoutHint')} on={swOn} off={swOff} />
                <Switch checked={feat.overtime} onChange={setFeature('overtime')} label={t('ft.overtime')} hint={t('ft.overtimeHint')} on={swOn} off={swOff} />
                {form && (
                  <div className={`st-ot${feat.overtime ? '' : ' st-off'}`}>
                    <p className="muted small">{feat.overtime ? L('شروط الأوفرتايم:', 'Overtime rules:') : L('الأوفرتايم مقفول. الأرقام دي هتشتغل لما تفتحه.', 'Overtime is off. These numbers apply once you turn it on.')}</p>
                    <div className="st-grid">{OT_KEYS.map(num)}</div>
                  </div>
                )}
              </section>

              <section className="card wide">
                <h2>{t('mp.title')}</h2>
                <p className="muted small">{t('mp.hint')}</p>
                {PERMISSIONS.map(([key, label, hint]) => (
                  <Switch key={key} checked={feat[key]} onChange={setFeature(key)} label={t(label)} hint={t(hint)} on={swOn} off={swOff} />
                ))}
              </section>
            </>
          )}

          {net && (
            <details className="card wide st-adv" open={advOpen} onToggle={(e) => setAdvOpen(e.currentTarget.open)}>
              <summary>
                <strong>{L('إعدادات متقدمة', 'Advanced settings')}</strong>
                <span className="muted small"> · {t('net.title')}{netDirty ? ' •' : ''}</span>
              </summary>
              <p className="muted small">{t('net.hint')}</p>
              <Switch checked={net.enabled} onChange={(v) => { setNet({ ...net, enabled: v }); edit(); }} label={t('net.enable')} on={swOn} off={swOff} />
              <label htmlFor="ips">{t('net.list')}</label>
              <textarea id="ips" rows={5} dir="ltr" value={net.text} onChange={(e) => { setNet({ ...net, text: e.target.value }); edit(); }} placeholder="192.168.1.*" />
              <p className="muted small">{t('net.example')}</p>
              <p className="muted small">{t('net.yourIp')}: <bdi>{net.yourIp}</bdi></p>
              <button className="btn secondary" type="button" onClick={addMine}>{t('net.addMine')}</button>
            </details>
          )}
        </>
      )}

      {tab === 'rules' && form && (
        <>
          {CARDS.map((c) => (
            <section className="card wide" key={c.en}>
              <h2>{L(c.ar, c.en)}</h2>
              <div className="st-grid">{c.keys.map(num)}</div>
            </section>
          ))}

          {warn && (
            <section className="card wide">
              <h2>{L('تنبيه وإنذار الغياب', 'Absence notice and warning')}</h2>
              <p className="muted small">
                {L(
                  'نسبة الغياب = أيام الغياب ÷ أيام الشغل من أول الشهر لحد النهارده. لما موظف يوصل للنسبة بيظهر لك اقتراح في الرئيسية وانت اللي تبعته. مفيش اقتراح قبل 5 أيام شغل وغياب يومين على الأقل. اكتب 0 لو عايز تقفل المستوى.',
                  'Absence ratio = absent days ÷ working days from the start of the month until today. When an employee reaches it, a suggestion shows on the home page and you send it. Nothing is suggested before 5 working days and at least 2 absent days. Write 0 to turn a level off.'
                )}
              </p>
              <div className="st-grid">
                <Num id="w-notice" label={L('نسبة التنبيه', 'Notice ratio')} unit="%" value={warn.notice} onChange={setWarnField('notice')} />
                <Num id="w-warning" label={L('نسبة الإنذار', 'Warning ratio')} unit="%" value={warn.warning} onChange={setWarnField('warning')} />
              </div>
            </section>
          )}

          <section className="card wide">
            <h2>{t('rl.restore')}</h2>
            <p className="muted small">{L('بيرجّع كل خانات القواعد (في التابات التلاتة) للقيم الافتراضية، بعدها اضغط حفظ عشان تتطبّق.', 'Puts every rule box back to its default value (in all three tabs). Press Save to apply.')}</p>
            <button className="btn secondary" type="button" onClick={restore}>{t('rl.restore')}</button>
          </section>
        </>
      )}

      {tab === 'rewards' && form && (
        <>
          <section className="card wide">
            <h2>{t('rl.g.commit')}</h2>
            <p className="muted small">{t('rl.levelsHint')}</p>
            <div className="st-grid">
              <Num id="r-good" label={L('حد "ملتزم"', '"Committed" limit')} unit="%" value={form.good} onChange={setField('good')} />
              <Num id="r-avg" label={L('حد "متوسط"', '"Average" limit')} unit="%" value={form.average} onChange={setField('average')} />
            </div>
          </section>

          <section className="card wide">
            <h2>{t('rl.tiers')}</h2>
            <p className="muted small">{t('rl.tiersHint')}</p>
            {form.tiers.length > 0 && (
              <div className="st-tier st-tier-head" aria-hidden="true">
                <span>{L('من نسبة التزام', 'From commitment')}</span>
                <span>{L('المبلغ', 'Amount')}</span>
                <span />
              </div>
            )}
            {form.tiers.map((x, i) => (
              <div className="st-tier" key={i}>
                <div className="st-input">
                  <input type="number" min="1" max="100" aria-label={t('rl.tierMin')} value={x.min} onChange={setTier(i, 'min')} />
                  <span className="st-unit">%</span>
                </div>
                <div className="st-input">
                  <input type="number" min="0" aria-label={t('rl.tierAmount')} value={x.amount} onChange={setTier(i, 'amount')} />
                  <span className="st-unit">{t('ot.cur')}</span>
                </div>
                <button type="button" className="btn small secondary" onClick={() => removeTier(i)}>{t('rl.remove')}</button>
              </div>
            ))}
            {form.tiers.length < 6 && <button type="button" className="btn small secondary st-add" onClick={addTier}>{t('rl.addTier')}</button>}
          </section>

          <section className="card wide">
            <h2>{L('حدود المديرين والإجازات', 'Manager and leave limits')}</h2>
            <div className="st-grid">{LIMIT_KEYS.map(num)}</div>
          </section>
        </>
      )}

      {dirty && (
        <div className="st-bar" role="region" aria-label={L('حفظ التعديلات', 'Save changes')}>
          <span>{L('فيه تعديلات لسه ما اتحفظتش', 'You have unsaved changes')}</span>
          <div className="actions">
            <button type="button" className="btn secondary" onClick={undo} disabled={busy}>{L('تراجع', 'Undo')}</button>
            <button type="button" className="btn" onClick={save} disabled={busy}>{L('حفظ', 'Save')}</button>
          </div>
        </div>
      )}

      {confirm && form && formOrig && (
        <div className="st-modal" role="presentation" onKeyDown={(e) => { if (e.key === 'Escape') setConfirm(false); }}>
          <div className="st-dialog" role="dialog" aria-modal="true" aria-labelledby="st-ct">
            <h2 id="st-ct">{L('تأكيد تغيير القواعد', 'Confirm the rule changes')}</h2>
            <p className="bad-text">{L('التغيير ده هيتطبّق على حساب كل الشهور، بما فيها الشهور اللي فاتت، ومفيش سجل بالقواعد القديمة.', 'This applies to the calculation of every month, including past months, and the old rules are not kept.')}</p>
            <ul className="st-changes">
              {KEYS.filter((k) => form[k] !== formOrig[k]).map((k) => (
                <li key={k}>{L(F[k][0], F[k][1])}: <bdi>{formOrig[k]}</bdi> {arrow} <bdi>{form[k]}</bdi></li>
              ))}
              {form.good !== formOrig.good && <li>{L('حد "ملتزم"', '"Committed" limit')}: <bdi>{formOrig.good}</bdi> {arrow} <bdi>{form.good}</bdi></li>}
              {form.average !== formOrig.average && <li>{L('حد "متوسط"', '"Average" limit')}: <bdi>{formOrig.average}</bdi> {arrow} <bdi>{form.average}</bdi></li>}
              {!same(form.tiers, formOrig.tiers) && <li>{L('شرايح بونص الالتزام اتعدّلت', 'The commitment bonus tiers changed')}</li>}
            </ul>
            <div className="actions">
              <button type="button" className="btn" onClick={doSave} disabled={busy} autoFocus>{L('تأكيد وحفظ', 'Confirm and save')}</button>
              <button type="button" className="btn secondary" onClick={() => setConfirm(false)} disabled={busy}>{L('رجوع', 'Back')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}