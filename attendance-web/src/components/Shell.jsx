import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useI18n } from '../i18n.jsx';
import Icon from './Icon.jsx';
import ThemeToggle from './ThemeToggle.jsx';
import { OWNER_GROUPS, ownerBadge } from './ownerNav.js';
import '../styles-shd.css';

// Personal view = the employee design with seven tabs. A plain employee always has it;
// a department manager has it only while the switch is on "personal".
export const isPlainEmployee = (user) => user.role !== 'owner' && !user.isManager;
export const isPersonal = (user, mode) => user.role !== 'owner' && (!user.isManager || mode === 'personal');

// True while the screen is as narrow as the query says (phones)
function useMedia(query) {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setMatch(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [query]);
  return match;
}

// The tabs depend on who is logged in. "badge" shows how many requests wait for this person.
// "main" marks the tabs that stay on the bottom bar of a phone; the others go inside the "More" menu.
// "desk" marks the extra tabs a manager keeps on the bar of a wide screen (all the others go inside "More").
// A tab has either "label" (a translation key) or "text" (Arabic and English written right here).
function tabsFor(user, pending, personal, fb, corr, unread) {
  if (user.role === 'owner') {
    // Each tab opens the first page of its group; the other pages of the group show as a switch under the bar
    return OWNER_GROUPS.map((g) => ({
      page: g.pages[0].page,
      label: g.label,
      text: g.text,
      icon: g.icon,
      main: g.main,
      badge: g.pages.reduce((sum, p) => sum + ownerBadge(p.page, pending, corr, fb), 0),
    }));
  }
  if (!personal) {
    return [
      { page: 'home', label: 'tab.home', icon: 'home', main: true },
      { page: 'team', label: 'tab.myTeam', icon: 'users', main: true },
      { page: 'teamrequests', text: ['الطلبات', 'Requests'], icon: 'calendar', badge: (pending.leaves || 0) + (pending.permissions || 0), main: true },
      { page: 'decisions', label: 'tab.decisions', icon: 'check', badge: pending.decisions, desk: true },
      { page: 'corrections', label: 'tab.corrections', icon: 'clock', badge: corr.pending },
      { page: 'deptreport', label: 'tab.deptReport', icon: 'chart' },
      { page: 'objections', text: ['الاعتراضات', 'Objections'], label: 'tab.deductions', icon: 'wallet', badge: pending.objections, desk: true },
      { page: 'adjustments', label: 'tab.adjust', icon: 'wallet' },
      { page: 'teamratings', label: 'tab.teamRatings', icon: 'star' },
      { page: 'feedback', label: 'tab.feedback', icon: 'list', badge: fb.inbox },
      { page: 'settings', label: 'tab.account', icon: 'user' },
    ];
  }
  return [
    { page: 'home', label: 'tab.home', icon: 'home', main: true },
    { page: 'myrequests', label: 'tab.requests', icon: 'calendar', badge: corr.decided, main: true },
    { page: 'notifications', text: ['الإشعارات', 'Notifications'], icon: 'bell', badge: unread, main: true },
    { page: 'salary', label: 'tab.salary', icon: 'wallet', main: true },
    { page: 'checkin', label: 'tab.myAttendance', icon: 'clock' },
    { page: 'log', text: ['سجلّي', 'My log'], icon: 'list' },
    { page: 'feedback', text: ['رسائلي', 'Messages'], icon: 'list', badge: fb.replies },
    { page: 'profile', label: 'tab.profile', icon: 'user' },
    { page: 'settings', label: 'tab.account', icon: 'user' },
  ];
}

export default function Shell({ user, page, mode, onModeChange, onNavigate, onLogout, children }) {
  const { t, lang } = useI18n();
  const [pending, setPending] = useState({ leaves: 0, permissions: 0 });
  const [unread, setUnread] = useState(0);
  const [fb, setFb] = useState({ inbox: 0, replies: 0 });
  const [corr, setCorr] = useState({ pending: 0, decided: 0 });
  const [moreOpen, setMoreOpen] = useState(false);
  const phone = useMedia('(max-width: 640px)');
  const personal = isPersonal(user, mode);
  // The bell is only for a manager on the department view; in the personal view "Notifications" is a tab
  const plain = user.role !== 'owner' && !personal;

  // Counts of waiting requests and unread news, refreshed every time the person moves to another page
  useEffect(() => {
    api.get('/inbox')
      .then((d) => { setPending(d.pending); setUnread(d.updates.length); })
      .catch(() => {});
    api.get('/feedback/counts').then(setFb).catch(() => {});
    api.get('/corrections/requests/counts').then(setCorr).catch(() => {});
  }, [page, user]);

  // The "More" menu closes when the person moves to another page, when the screen gets wide, or on Escape
  useEffect(() => { setMoreOpen(false); }, [page, phone, mode]);
  useEffect(() => {
    if (!moreOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setMoreOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [moreOpen]);

  const tabs = tabsFor(user, pending, personal, fb, corr, unread);
  // The manager's department view has ten tabs: on a wide screen it keeps the main ones and puts the rest in "More"
  const compact = user.role !== 'owner' && !personal;
  const showAll = !phone && !compact;
  const onBar = (tab) => showAll || tab.main || (!phone && tab.desk);
  const shown = tabs.filter(onBar);
  const more = showAll ? [] : tabs.filter((tab) => !onBar(tab));
  const moreActive = more.some((tab) => tab.page === page);
  const moreBadge = more.reduce((sum, tab) => sum + (tab.badge || 0), 0);
  const nameOf = (tab) => (tab.text ? tab.text[lang === 'ar' ? 0 : 1] : t(tab.label));

  function go(target) {
    setMoreOpen(false);
    onNavigate(target);
  }

  return (
    <>
      <header className="frame-top">
        <div className="frame-bar">
          <button className="brand" onClick={() => onNavigate('home')}>{t('app.name')}</button>
          <nav className="tabs" aria-label={t('shell.nav')}>
            {shown.map((tab) => (
              <button key={tab.page} className={page === tab.page ? 'on' : ''} onClick={() => go(tab.page)} aria-current={page === tab.page ? 'page' : undefined}>
                <Icon name={tab.icon} />
                <span>{nameOf(tab)}</span>
                {tab.badge > 0 && <span className="badge">{tab.badge}</span>}
              </button>
            ))}
            {more.length > 0 && (
              <button
                className={moreActive || moreOpen ? 'on' : ''}
                onClick={() => setMoreOpen((open) => !open)}
                aria-expanded={moreOpen}
                aria-haspopup="dialog"
              >
                <Icon name="list" />
                <span>{t('shell.more')}</span>
                {moreBadge > 0 && <span className="badge">{moreBadge}</span>}
              </button>
            )}
          </nav>
          {user.isManager && user.role !== 'owner' && (
            <div className="seg" role="group" aria-label={t('mode.label')}>
              <button className={personal ? 'on' : ''} onClick={() => onModeChange('personal')} aria-pressed={personal}>{t('mode.personal')}</button>
              <button className={personal ? '' : 'on'} onClick={() => onModeChange('dept')} aria-pressed={!personal}>{t('mode.dept')}</button>
            </div>
          )}
          {plain ? (
            <button className={`logout${page === 'notifications' ? ' on' : ''}`} onClick={() => go('notifications')} aria-label={t('shell.notifications')}>
              <span className="bellwrap"><Icon name="bell" />{unread > 0 && <span className="badge dot">{unread}</span>}</span>
              <span>{t('shell.notifications')}</span>
            </button>
          ) : null}
          <ThemeToggle />
          <button className="logout" onClick={onLogout} aria-label={t('shell.logout')}>
            <Icon name="logout" />
            <span>{t('shell.logoutShort')}</span>
          </button>
        </div>

        {moreOpen && more.length > 0 && (
          <>
            <div className="more-backdrop" onClick={() => setMoreOpen(false)} />
            <div className={`more-sheet${phone ? '' : ' desk'}`} role="dialog" aria-label={t('shell.more')}>
              {more.map((tab) => (
                <button key={tab.page} className={`more-item${page === tab.page ? ' on' : ''}`} onClick={() => go(tab.page)}>
                  <Icon name={tab.icon} />
                  <span>{nameOf(tab)}</span>
                  {tab.badge > 0 && <span className="badge">{tab.badge}</span>}
                </button>
              ))}
            </div>
          </>
        )}
      </header>
      <main className={`frame-main${personal ? ' wide' : ''}`}>{children}</main>
    </>
  );
}