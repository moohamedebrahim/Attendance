import { useEffect, useState } from 'react';
import { api } from './api.js';
import Login from './pages/Login.jsx';
import ChangePassword from './pages/ChangePassword.jsx';
import ForcedPassword from './pages/ForcedPassword.jsx';
import Report from './pages/Report.jsx';
import Departments from './pages/Departments.jsx';
import Team from './pages/Team.jsx';
import TeamRequests from './pages/TeamRequests.jsx';
import TeamRatings from './pages/TeamRatings.jsx';
import Bonuses from './pages/Bonuses.jsx';
import Holidays from './pages/Holidays.jsx';
import Corrections from './pages/Corrections.jsx';
import AuditLog from './pages/AuditLog.jsx';
import Settings from './pages/Settings.jsx';
import Shell, { isPersonal } from './components/Shell.jsx';
import SubNav from './components/SubNav.jsx';
import { ownerGroupOf } from './components/ownerNav.js';
import OvertimePrompt from './components/OvertimePrompt.jsx';
import OvertimeToday from './components/OvertimeToday.jsx';
import Decisions from './components/Decisions.jsx';
import ActionDialog from './components/ActionDialog.jsx';
import { employeePage } from './pages/employeePages.jsx';
import { useI18n } from './i18n.jsx';
import Account from './pages/Account.jsx';
import Objections from './pages/Objections.jsx';
import Adjustments from './pages/Adjustments.jsx';
import MgrHome from './pages/MgrHome.jsx';
import OwnerHome from './pages/OwnerHome.jsx';
import OwnerTeam from './pages/OwnerTeam.jsx';
import OwnerDeductions from './pages/OwnerDeductions.jsx';
import OwnerRequests from './pages/OwnerRequests.jsx';
import OwnerReports from './pages/OwnerReports.jsx';
import OwnerEmployee from './pages/OwnerEmployee.jsx';
import OwnerManagers from './pages/OwnerManagers.jsx';
import OwnerManager from './pages/OwnerManager.jsx';
import OwnerAnalytics from './pages/OwnerAnalytics.jsx';
import OwnerCost from './pages/OwnerCost.jsx';
import OwnerAccount from './pages/OwnerAccount.jsx';
import Feedback from './pages/Feedback.jsx';

export default function App() {
  const { t } = useI18n();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(api.hasToken());
  const [page, setPage] = useState('home');
  const [employeeId, setEmployeeId] = useState(null); // the employee whose page the owner is looking at
  const [managerId, setManagerId] = useState(null); // the department manager whose page the owner is looking at
  const [fromManager, setFromManager] = useState(false); // the employee page was opened from a manager page
  // A department manager switches between "personal" (like an employee) and "dept" (managing the team)
  const [mode, setMode] = useState(() => {
    try { return localStorage.getItem('attendance_mode') === 'personal' ? 'personal' : 'dept'; } catch { return 'dept'; }
  });

  function changeMode(m) {
    try { localStorage.setItem('attendance_mode', m); } catch { /* ignore */ }
    setMode(m);
    setPage('home');
  }

  // If a token is saved in the browser, ask the server who we are
  useEffect(() => {
    if (!api.hasToken()) return;
    api.me()
      .then(setUser)
      .catch(() => api.logout())
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="center"><p className="muted">{t('common.loading')}</p></div>;
  if (!user) return <Login onLoggedIn={setUser} />;

  // After a password reset the person must choose a new password before seeing anything else
  if (user.mustChangePassword) {
    return <ForcedPassword onDone={() => api.me().then((u) => { setUser(u); setPage('home'); })} onLogout={handleLogout} />;
  }

  const goHome = () => setPage('home');
  const isOwner = user.role === 'owner';

  function handleLogout() {
    api.logout();
    setUser(null);
    setPage('home');
  }

  function openEmployee(id) {
    setFromManager(false);
    setEmployeeId(id);
    setPage('employee');
  }

  function openManager(id) {
    setManagerId(id);
    setPage('manager');
  }

  // From a manager page: open one of his people (or himself); "back" returns to that manager
  function openEmployeeFromManager(id) {
    setFromManager(true);
    setEmployeeId(id);
    setPage('employee');
  }

  // After the person edits his own details, load them again so the name shown everywhere is the new one
  function refreshUser() {
    api.me().then(setUser).catch(() => {});
  }

  function renderPage() {
    // The employee design (also used by a manager while on "personal")
    if (isPersonal(user, mode)) {
      const p = employeePage(page, { user, onNavigate: setPage, onBack: goHome });
      if (p) return p;
    }

    // The bell of a manager on the department view opens the same notifications page as the personal view
    if (page === 'notifications' && user.isManager && !isOwner) {
      const n = employeePage('notifications', { user, onNavigate: setPage, onBack: goHome });
      if (n) return n;
    }

    // The manager's department home
    if (page === 'home' && user.isManager && !isOwner) return <MgrHome onNavigate={setPage} />;
    // The owner's requests (leaves, permissions, loans, remote work) live in one page
    if ((page === 'requests' || page === 'permissions' || page === 'loans') && isOwner) {
      return <OwnerRequests key={page} initial={page === 'permissions' ? 'perms' : page === 'loans' ? 'loans' : undefined} />;
    }
    if (page === 'decisions' && (isOwner || user.isManager)) return <Decisions />;
    if (page === 'home' && isOwner) return <OwnerHome onNavigate={setPage} />;
    if (page === 'employees' && isOwner) return <OwnerTeam onOpenEmployee={openEmployee} />;
    if (page === 'employee' && isOwner && employeeId) return <OwnerEmployee id={employeeId} onBack={() => setPage(fromManager && managerId ? 'manager' : 'employees')} />;
    if (page === 'managers' && isOwner) return <OwnerManagers onOpenManager={openManager} />;
    if (page === 'manager' && isOwner && managerId) return <OwnerManager id={managerId} onBack={() => setPage('managers')} onOpenEmployee={openEmployeeFromManager} />;
    if (page === 'report' && isOwner) return <OwnerReports />;
    if (page === 'analytics' && isOwner) return <OwnerAnalytics onOpenEmployee={openEmployee} />;
    if (page === 'approvals' && isOwner) return <OwnerRequests key="approvals" initial="bonus" />;
    if (page === 'salaries' && isOwner) return <OwnerCost />;
    if (page === 'password' && isOwner) return <OwnerAccount onSaved={refreshUser} />;
    if (page === 'departments' && isOwner) return <Departments onBack={goHome} onOpenManager={openManager} />;
    if (page === 'team' && user.isManager) return <Team onBack={goHome} />;
    // Leaves and permissions of the team live in one page; the two old page names still open it
    if ((page === 'teamrequests' || page === 'teamleaves' || page === 'teampermissions') && user.isManager) {
      return <TeamRequests key={page} initial={page === 'teampermissions' ? 'perms' : 'leaves'} />;
    }
    if (page === 'teamratings' && user.isManager) return <TeamRatings onBack={goHome} />;
    if (page === 'bonuses' && isOwner) return <Bonuses onBack={goHome} onNavigate={setPage} />;
    // Corrections: requests, people who forgot to check out, and fixing a day by hand ('forgotten' opens that tab)
    if ((page === 'corrections' || page === 'forgotten') && (isOwner || user.isManager)) {
      return <><OvertimeToday /><Corrections key={page} initial={page === 'forgotten' ? 'forgotten' : undefined} /></>;
    }
    if (page === 'audit' && isOwner) return <AuditLog onBack={goHome} />;
    if (page === 'holidays') return <Holidays onBack={goHome} isOwner={isOwner} />;
    if (page === 'password') return <ChangePassword onBack={goHome} />;
    if (page === 'settings') return isOwner ? <Settings user={user} onBack={goHome} onOpenPassword={() => setPage('password')} /> : <Account onOpenPassword={() => setPage('password')} />;
    if (page === 'objections' && (isOwner || user.isManager)) return isOwner ? <OwnerDeductions /> : <Objections path="/objections/team" isOwner={false} />;
    if (page === 'adjustments' && (isOwner || user.isManager)) return <Adjustments isOwner={isOwner} />;
    if (page === 'deptreport') return <Report scope="dept" />;
    if (page === 'feedback' && (isOwner || user.isManager)) return <Feedback view="inbox" />;

    // Any other page name opens the person's own home
    if (isOwner) return <OwnerHome onNavigate={setPage} />;
    if (user.isManager && !isPersonal(user, mode)) return <MgrHome onNavigate={setPage} />;
    return employeePage('home', { user, onNavigate: setPage, onBack: goHome });
  }

  // Which tab lights up. The owner's tabs group several pages (see ownerNav.js); for a manager the old
  // leave / permission page names belong to the "Requests" tab.
  const ownerGroup = isOwner ? ownerGroupOf(page, fromManager) : null;
  const shellPage = ownerGroup
    ? ownerGroup.pages[0].page
    : (page === 'teamleaves' || page === 'teampermissions') ? 'teamrequests'
      : page === 'forgotten' ? 'corrections'
        : page;

  return (
    <>
      <Shell user={user} page={shellPage} mode={mode} onModeChange={changeMode} onNavigate={setPage} onLogout={handleLogout}>
        {user.role === 'employee' && <OvertimePrompt />}
        {isOwner && <SubNav page={page} fromManager={fromManager} onNavigate={setPage} />}
        {renderPage()}
      </Shell>
      <ActionDialog user={user} watch={!isOwner} onNavigate={setPage} />
    </>
  );
}