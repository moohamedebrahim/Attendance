import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { EMP } from './i18n-emp.js';
import { REQ } from './i18n-req.js';
import { MGR } from './i18n-mgr.js';
import { MY } from './i18n-my.js';
import { ADJ } from './i18n-adj.js';
import { STAFF } from './i18n-staff.js';
import { RQ } from './i18n-rq.js';
import { REP } from './i18n-rep.js';
import { MV } from './i18n-mv.js';
import { TM } from './i18n-tm.js';
import { RT } from './i18n-rt.js';
import { MISC } from './i18n-misc.js';
  
// All words shown on screen live here, once in Arabic and once in English.
// Use {name} style placeholders for values that change.
const DICT = {
  ar: {
    'app.name': 'الحضور',
    'common.loading': 'جاري التحميل...',

    'login.title': 'الحضور',
    'login.sub': 'سجّل دخولك للمتابعة',
    'login.email': 'البريد الإلكتروني',
    'login.password': 'كلمة السر',
    'login.submit': 'تسجيل الدخول',
    'login.busy': 'جاري الدخول...',

    'shell.nav': 'التنقل',
    'shell.logout': 'تسجيل الخروج',
    'shell.logoutShort': 'خروج',
    'shell.settings': 'الإعدادات',

    'tab.home': 'الرئيسية',
    'tab.employees': 'الموظفون',
    'tab.reports': 'التقارير',
    'tab.leaves': 'الإجازات',
    'tab.permissions': 'الأذونات',
    'tab.myTeam': 'فريقي',
    'tab.teamLeaves': 'إجازات الفريق',
    'tab.teamPermissions': 'أذونات الفريق',
    'tab.myAttendance': 'حضوري',
    'tab.myLeaves': 'إجازاتي',
    'tab.myPermissions': 'أذوناتي',
    'tab.myRatings': 'تقييماتي',

    'role.owner': 'المالك',
    'role.employee': 'موظف',

    'home.welcome': 'أهلًا، {name}',
    'home.managerOf': 'مدير قسم {dept}',
    'home.today': 'اليوم',
    'home.notCheckedIn': 'لم تسجّل حضورك بعد.',
    'home.checkedInAt': 'وقت الحضور',
    'home.status': 'الحالة',
    'home.checkedOutAt': 'وقت الانصراف',
    'home.worked': 'ساعات العمل',
    'home.checkIn': 'تسجيل حضور',
    'home.checkOut': 'تسجيل انصراف',
    'home.done': 'انتهى يومك. نراك غدًا!',
    'home.lateMin': '(تأخير {n} دقيقة)',
    'home.updates': 'جديدك',
    'home.markRead': 'تمت القراءة',
    'upd.leave': 'إجازة',
    'upd.permission': 'إذن',
    'upd.approved': 'تمت الموافقة',
    'upd.rejected': 'تم الرفض',

    'status.on_time': 'في الوقت',
    'status.late': 'متأخر',
    'status.very_late': 'متأخر جدًا',

    'fmt.hm': '{h} س {m} د',
    'fmt.m': '{m} د',

    'group.work': 'عملي',
    'group.team': 'فريقي',
    'group.waiting': 'بانتظارك',
    'group.people': 'الموظفون والرواتب',
    'group.company': 'الشركة',
    'group.account': 'الحساب',

    'item.attendanceLog': 'سجل حضوري',
    'item.myLeaves': 'إجازاتي',
    'item.myPermissions': 'أذوناتي',
    'item.myRatings': 'تقييماتي',
    'item.holidays': 'الإجازات الرسمية',
    'item.myTeam': 'فريقي',
    'item.teamLeaves': 'طلبات إجازات الفريق',
    'item.teamPermissions': 'طلبات أذونات الفريق',
    'item.fixTeam': 'تعديل حضور الفريق',
    'item.rateTeam': 'تقييم فريقي',
    'item.leaveRequests': 'طلبات الإجازات',
    'item.permissionRequests': 'طلبات الأذونات',
    'item.report': 'التقرير الشهري',
    'item.bonuses': 'التقييمات والمكافآت',
    'item.fixAttendance': 'تعديل الحضور',
    'item.employees': 'إدارة الموظفين',
    'item.departments': 'الأقسام',
    'item.audit': 'سجل العمليات',
    'item.settings': 'الإعدادات',
    'item.changePassword': 'تغيير كلمة السر',
    'item.logout': 'تسجيل الخروج',

    'settings.title': 'الإعدادات',
    'settings.language': 'اللغة',
    'settings.languageHint': 'تتغير لغة كل الشاشات واتجاه الكتابة.',
    'settings.account': 'الحساب',
    'settings.signedInAs': 'مسجّل الدخول باسم',
    'settings.back': 'رجوع',

    'page.teamLeaves': 'طلبات إجازات الفريق',
    'page.teamPermissions': 'طلبات أذونات الفريق',
  },
  en: {
    'app.name': 'Attendance',
    'common.loading': 'Loading...',

    'login.title': 'Attendance',
    'login.sub': 'Log in to continue',
    'login.email': 'Email',
    'login.password': 'Password',
    'login.submit': 'Log in',
    'login.busy': 'Logging in...',

    'shell.nav': 'Navigation',
    'shell.logout': 'Log out',
    'shell.logoutShort': 'Log out',
    'shell.settings': 'Settings',

    'tab.home': 'Home',
    'tab.employees': 'Employees',
    'tab.reports': 'Reports',
    'tab.leaves': 'Leaves',
    'tab.permissions': 'Permissions',
    'tab.myTeam': 'Team',
    'tab.teamLeaves': 'Leaves',
    'tab.teamPermissions': 'Permissions',
    'tab.myAttendance': 'Attendance',
    'tab.myLeaves': 'Leaves',
    'tab.myPermissions': 'Permissions',
    'tab.myRatings': 'Ratings',

    'role.owner': 'Owner',
    'role.employee': 'Employee',

    'home.welcome': 'Welcome, {name}',
    'home.managerOf': 'Manager of {dept}',
    'home.today': 'Today',
    'home.notCheckedIn': 'You have not checked in yet.',
    'home.checkedInAt': 'Checked in',
    'home.status': 'Status',
    'home.checkedOutAt': 'Checked out',
    'home.worked': 'Worked',
    'home.checkIn': 'Check in',
    'home.checkOut': 'Check out',
    'home.done': 'You are done for today. See you tomorrow!',
    'home.lateMin': '({n} min late)',
    'home.updates': 'Updates',
    'home.markRead': 'Mark as read',
    'upd.leave': 'Leave',
    'upd.permission': 'Permission',
    'upd.approved': 'approved',
    'upd.rejected': 'rejected',

    'status.on_time': 'On time',
    'status.late': 'Late',
    'status.very_late': 'Very late',

    'fmt.hm': '{h}h {m}m',
    'fmt.m': '{m}m',

    'group.work': 'My work',
    'group.team': 'My team',
    'group.waiting': 'Waiting for you',
    'group.people': 'People and pay',
    'group.company': 'Company',
    'group.account': 'Account',

    'item.attendanceLog': 'My attendance log',
    'item.myLeaves': 'My leaves',
    'item.myPermissions': 'My permissions',
    'item.myRatings': 'My ratings',
    'item.holidays': 'Company holidays',
    'item.myTeam': 'My team',
    'item.teamLeaves': 'Team leave requests',
    'item.teamPermissions': 'Team permission requests',
    'item.fixTeam': 'Fix team attendance',
    'item.rateTeam': 'Rate my team',
    'item.leaveRequests': 'Leave requests',
    'item.permissionRequests': 'Permission requests',
    'item.report': 'Monthly report',
    'item.bonuses': 'Ratings and bonuses',
    'item.fixAttendance': 'Fix attendance',
    'item.employees': 'Manage employees',
    'item.departments': 'Departments',
    'item.audit': 'Audit log',
    'item.settings': 'Settings',
    'item.changePassword': 'Change password',
    'item.logout': 'Log out',

    'settings.title': 'Settings',
    'settings.language': 'Language',
    'settings.languageHint': 'Changes the language of every screen and the reading direction.',
    'settings.account': 'Account',
    'settings.signedInAs': 'Signed in as',
    'settings.back': 'Back',

    'page.teamLeaves': 'Team leave requests',
    'page.teamPermissions': 'Team permission requests',
  },
  
};

Object.assign(DICT.ar, EMP.ar);
Object.assign(DICT.en, EMP.en);
Object.assign(DICT.ar, REQ.ar);
Object.assign(DICT.en, REQ.en);
Object.assign(DICT.ar, MGR.ar);
Object.assign(DICT.en, MGR.en);
Object.assign(DICT.ar, MY.ar);
Object.assign(DICT.en, MY.en);
Object.assign(DICT.ar, ADJ.ar);
Object.assign(DICT.en, ADJ.en);
Object.assign(DICT.ar, STAFF.ar);
Object.assign(DICT.en, STAFF.en);
Object.assign(DICT.ar, RQ.ar);
Object.assign(DICT.en, RQ.en);
Object.assign(DICT.ar, REP.ar);
Object.assign(DICT.en, REP.en);
Object.assign(DICT.ar, MV.ar);
Object.assign(DICT.en, MV.en);
Object.assign(DICT.ar, TM.ar);
Object.assign(DICT.en, TM.en);
Object.assign(DICT.ar, RT.ar);
Object.assign(DICT.en, RT.en);
Object.assign(DICT.ar, MISC.ar);
Object.assign(DICT.en, MISC.en);

const STORAGE_KEY = 'attendance_lang';
const LangContext = createContext(null);

function readSaved() {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === 'en' || v === 'ar' ? v : 'ar';
  } catch {
    return 'ar';
  }
}

// "{n} دقيقة" / "{n} د" / "{n} min" in a text
const MINUTES_PART = /\{n\}\s*(?:دقيقة|د|min)(?![\p{L}])/u;

// 164 -> "2 س 44 د" / "2h 44m"
function hoursAndMinutes(total, lang) {
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (lang === 'ar') return m ? `${h} س ${m} د` : `${h} س`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function LangProvider({ children }) {
  const [lang, setLangState] = useState(readSaved);

  // Direction and language of the whole page follow the chosen language
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title = DICT[lang]['app.name'];
  }, [lang]);

  const setLang = useCallback((next) => {
    try { localStorage.setItem(STORAGE_KEY, next); } catch { /* private mode: just keep it for this visit */ }
    setLangState(next);
  }, []);

  const value = useMemo(() => {
    const words = DICT[lang];
    const t = (key, vars) => {
      let s = words[key] ?? DICT.en[key] ?? key;
      if (vars) {
        // A text like "late {n} minutes" with an hour or more shows hours and minutes instead
        if (typeof vars.n === 'number' && vars.n >= 60) s = s.replace(MINUTES_PART, () => hoursAndMinutes(vars.n, lang));
        for (const k of Object.keys(vars)) s = s.split(`{${k}}`).join(String(vars[k]));
      }
      return s;
    };
    const locale = lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US';
    return { lang, setLang, t, locale };
  }, [lang, setLang]);

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useI18n() {
  return useContext(LangContext);
}