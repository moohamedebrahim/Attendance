import EmpHome from './EmpHome.jsx';
import EmpCheckin from './EmpCheckin.jsx';
import EmpRequests from './EmpRequests.jsx';
import EmpSalary from './EmpSalary.jsx';
import EmpLog from './EmpLog.jsx';
import Notifications from './Notifications.jsx';
import Account from './Account.jsx';
import Feedback from './Feedback.jsx';
import Profile from './Profile.jsx';

// The pages of the new employee design. Returns null for any other page name,
// so App.jsx falls back to the pages it already had (change password, month view, ...).
export function employeePage(page, { user, onNavigate, onBack }) {
  switch (page) {
    case 'home': return <EmpHome onNavigate={onNavigate} />;
    case 'checkin': return <EmpCheckin user={user} />;
    case 'myrequests': return <EmpRequests onBack={onBack} />;
    case 'salary': return <EmpSalary />;
    case 'log': return <EmpLog />;
    case 'feedback': return <Feedback view="send" />;
    case 'notifications': return <Notifications />;
    case 'profile': return <Profile own />;
    case 'settings': return <Account onOpenPassword={() => onNavigate('password')} />;
    default: return null;
  }
}