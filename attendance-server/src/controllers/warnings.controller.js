const mongoose = require('mongoose');
const User = require('../models/User');
const Department = require('../models/Department');
const Warning = require('../models/Warning');
const CompanySetting = require('../models/CompanySetting');
const { buildTeamMonth } = require('./dashboard.controller');
const { dateKey, monthKey } = require('../utils/time');
const { audit } = require('../utils/audit');

const DEFAULTS = { notice: 15, warning: 25 };
const MIN_WORKING = 5; // no suggestion before this many working days have passed in the month
const MIN_ABSENT = 2; // ... and at least this many absent days
const LEVELS = ['notice', 'warning'];
const LEVEL_WORD = { notice: 'تنبيه', warning: 'إنذار' };

async function getThresholds() {
  const s = await CompanySetting.findOne({ key: 'company' });
  const pick = (v, d) => (Number.isInteger(v) ? v : d);
  return {
    notice: pick(s && s.warnNoticePercent, DEFAULTS.notice),
    warning: pick(s && s.warnWarningPercent, DEFAULTS.warning),
  };
}

// Absent days out of the working days, from the first of the month until today.
// Days off, holidays, leaves, days still waiting, cancelled and forgiven absences do not count at all.
function absenceOf(b, today) {
  let work = 0;
  let absent = 0;
  for (const d of b.days) {
    if (d.date > today) continue;
    if (d.status === 'on_time' || d.status === 'late' || d.status === 'very_late') work += 1;
    else if (d.status === 'absent') {
      if (d.cancelled || d.forgiven) continue;
      work += 1;
      absent += 1;
    }
  }
  return { work, absent, percent: work ? Math.round((absent / work) * 100) : 0 };
}

// The highest level this ratio reached, or null
function levelOf(a, th) {
  if (a.work < MIN_WORKING || a.absent < MIN_ABSENT) return null;
  if (th.warning > 0 && a.absent * 100 >= th.warning * a.work) return 'warning';
  if (th.notice > 0 && a.absent * 100 >= th.notice * a.work) return 'notice';
  return null;
}

function defaultText(level, a, month) {
  const base = `غبت ${a.absent} يوم من ${a.work} يوم شغل في شهر ${month} (${a.percent}%).`;
  return level === 'warning'
    ? `إنذار: ${base} لو الغياب كمّل هيتم التعامل معاه حسب سياسة الشركة.`
    : `تنبيه: ${base} لو عندك ظرف كلّم مديرك.`;
}

const asItem = (w, sentByName) => ({
  id: w._id,
  month: w.month,
  level: w.level,
  percent: w.percent,
  absentDays: w.absentDays,
  workDays: w.workDays,
  text: w.text,
  sentBy: sentByName || '',
  createdAt: w.createdAt,
  seen: Boolean(w.seenAt),
});

// GET /api/warnings/settings  (owner)
async function getSettings(req, res, next) {
  try {
    res.json(await getThresholds());
  } catch (err) {
    next(err);
  }
}

// PATCH /api/warnings/settings  (owner)  { notice, warning }  (0 = that level is off)
async function saveSettings(req, res, next) {
  try {
    const notice = Number(req.body.notice);
    const warning = Number(req.body.warning);
    const ok = (n) => Number.isInteger(n) && n >= 0 && n <= 100;
    if (!ok(notice) || !ok(warning)) return res.status(400).json({ error: 'نسب الغياب لازم تكون أرقام صحيحة من 0 لـ 100.' });
    if (notice > 0 && warning > 0 && notice >= warning) return res.status(400).json({ error: 'نسبة التنبيه لازم تكون أقل من نسبة الإنذار.' });
    await CompanySetting.findOneAndUpdate(
      { key: 'company' },
      { $set: { warnNoticePercent: notice, warnWarningPercent: warning } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    await audit(req, 'warning.settings', `Changed the absence ratios: notice ${notice}%, warning ${warning}%`);
    res.json({ notice, warning });
  } catch (err) {
    next(err);
  }
}

// GET /api/warnings/proposals  (owner) -> who reached a level this month and has not got it yet
async function proposals(req, res, next) {
  try {
    const th = await getThresholds();
    const today = dateKey();
    const month = monthKey();
    const members = await User.find({ role: 'employee', isActive: true });
    const built = await buildTeamMonth(members, month, today);
    const sent = await Warning.find({ month, user: { $in: members.map((u) => u._id) } }).select('user level');
    const had = new Set(sent.map((w) => `${w.user}|${w.level}`));
    const depts = await Department.find();
    const deptName = new Map(depts.map((d) => [String(d._id), d.name]));

    const out = [];
    for (const b of built) {
      const a = absenceOf(b, today);
      const level = levelOf(a, th);
      if (!level) continue;
      if (had.has(`${b.user._id}|warning`)) continue; // already got the highest level
      if (level === 'notice' && had.has(`${b.user._id}|notice`)) continue;
      out.push({
        userId: b.user._id,
        name: b.user.name,
        department: b.user.department ? deptName.get(String(b.user.department)) || '' : '',
        level,
        percent: a.percent,
        absentDays: a.absent,
        workDays: a.work,
        month,
        text: defaultText(level, a, month),
      });
    }
    out.sort((x, y) => (x.level === y.level ? y.percent - x.percent : x.level === 'warning' ? -1 : 1));
    res.json(out);
  } catch (err) {
    next(err);
  }
}

// POST /api/warnings  (owner)  { userId, level, text }
// The ratio is worked out again here, so a stale page can never send a warning that is not deserved.
async function send(req, res, next) {
  try {
    const { userId, level } = req.body;
    const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
    if (!mongoose.isValidObjectId(userId) || !LEVELS.includes(level)) return res.status(400).json({ error: 'بيانات الإنذار مش صحيحة.' });
    if (!text || text.length > 500) return res.status(400).json({ error: 'اكتب نص الرسالة (لحد 500 حرف).' });

    const member = await User.findOne({ _id: userId, role: 'employee', isActive: true });
    if (!member) return res.status(404).json({ error: 'الموظف مش موجود.' });

    const th = await getThresholds();
    const today = dateKey();
    const month = monthKey();
    const [b] = await buildTeamMonth([member], month, today);
    const a = absenceOf(b, today);
    const reached = levelOf(a, th);
    const enough = reached === 'warning' || (reached === 'notice' && level === 'notice');
    if (!enough) return res.status(409).json({ error: 'نسبة الغياب اتغيّرت ومبقتش توصل لالمستوى ده. حدّث الصفحة.' });

    try {
      const w = await Warning.create({
        user: member._id,
        month,
        level,
        percent: a.percent,
        absentDays: a.absent,
        workDays: a.work,
        text,
        sentBy: req.user._id,
      });
      await audit(req, 'warning.send', `Sent a ${level} to ${member.name}: absent ${a.absent} of ${a.work} days (${a.percent}%)`);
      res.status(201).json(asItem(w, req.user.name));
    } catch (err) {
      if (err && err.code === 11000) return res.status(409).json({ error: `الموظف ده اتبعتله ${LEVEL_WORD[level]} الشهر ده قبل كده.` });
      throw err;
    }
  } catch (err) {
    next(err);
  }
}

// GET /api/warnings/mine  -> my own notices and warnings (newest first)
async function mine(req, res, next) {
  try {
    const list = await Warning.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(12).populate('sentBy', 'name');
    res.json(list.map((w) => asItem(w, w.sentBy ? w.sentBy.name : '')));
  } catch (err) {
    next(err);
  }
}

// POST /api/warnings/mine/seen  -> "I read them"
async function markSeen(req, res, next) {
  try {
    await Warning.updateMany({ user: req.user._id, seenAt: null }, { $set: { seenAt: new Date() } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

// GET /api/warnings/user/:id  -> the log of one employee: for the owner and for the manager of his department
async function forUser(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'الموظف مش موجود.' });
    const target = await User.findById(req.params.id);
    if (!target) return res.status(404).json({ error: 'الموظف مش موجود.' });
    if (req.user.role !== 'owner') {
      const department = await Department.findOne({ manager: req.user._id });
      const mineTeam = department && target.department && String(target.department) === String(department._id);
      if (!mineTeam) return res.status(403).json({ error: 'مش من فريقك.' });
    }
    const list = await Warning.find({ user: target._id }).sort({ createdAt: -1 }).limit(36).populate('sentBy', 'name');
    res.json(list.map((w) => asItem(w, w.sentBy ? w.sentBy.name : '')));
  } catch (err) {
    next(err);
  }
}

module.exports = { getSettings, saveSettings, proposals, send, mine, markSeen, forUser };