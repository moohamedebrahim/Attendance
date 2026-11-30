// Turns the English sentences the server writes in the audit log into Arabic.
// A sentence that is not known stays as it is.

const STATUS = { on_time: 'في الموعد', late: 'متأخر', very_late: 'تأخير كبير', absent: 'غائب' };
const BONUS = { pending: 'بانتظار القرار', approved: 'تمت الموافقة', rejected: 'مرفوض', cancelled: 'ملغي' };
const FIELD = {
  name: 'الاسم', email: 'البريد الإلكتروني', phone: 'رقم الهاتف',
  specialty: 'التخصص', address: 'العنوان', workDept: 'القسم',
  companyId: 'رقم الموظف', hireDate: 'تاريخ التعيين',
};
const POINT = { green: 'أخضر', red: 'أحمر', black: 'أسود' };

// One change in a line like "Updated Mona Said: department changed, account enabled"
function change(part) {
  const salary = part.match(/^base salary -> (\d+)$/);
  if (salary) return `المرتب الأساسي ← ${salary[1]}`;
  let m = part.match(/^name -> (.+)$/);
  if (m) return `الاسم ← ${m[1]}`;
  m = part.match(/^shift start (\S+) -> (\S+)$/);
  if (m) return `بداية الوردية من ${m[1]} إلى ${m[2]}`;
  m = part.match(/^shift end (\S+) -> (\S+)$/);
  if (m) return `نهاية الوردية من ${m[1]} إلى ${m[2]}`;
  m = part.match(/^weekly days off (\[.*\]) -> (\[.*\])$/);
  if (m) return `الإجازة الأسبوعية من ${m[1]} إلى ${m[2]}`;
  m = part.match(/^annual leave days -> (.+)$/);
  if (m) return `أيام الإجازة السنوية ← ${m[1] === 'company default' ? 'حسب الشركة' : m[1]}`;
  const known = {
    'department changed': 'تغيير القسم',
    'password reset': 'إعادة تعيين كلمة السر',
    'account enabled': 'تفعيل الحساب',
    'account disabled': 'تعطيل الحساب',
  };
  return known[part] || part;
}

const RULES = [
  {
    // Rated Mona for 2026-10: 4 stars, bonus 200 (pending)
    re: /^Rated (.+) for (\d{4}-\d{2}): (\d) stars(?:, bonus (\d+) \((\w+)\))?$/,
    ar: (m) => `قيّم ${m[1]} عن شهر ${m[2]}: ${m[3]} نجوم${m[4] ? `، بونص ${m[4]} (${BONUS[m[5]] || m[5]})` : ''}`,
  },
  {
    // Bonus 200 for Mona (2026-10): approved   (the bonus asked in a rating)
    re: /^Bonus (\d+) for (.+) \((\d{4}-\d{2})\): (approved|rejected)$/,
    ar: (m) => `${m[4] === 'approved' ? 'وافق على' : 'رفض'} بونص ${m[1]} لـ ${m[2]} عن شهر ${m[3]}`,
  },
  {
    // bonus 5000 for Salma Mohamed (2026-10): approved   (manual bonus / deduction)
    re: /^(bonus|deduction) (\d+) for (.+) \((\d{4}-\d{2})\): (\w+)$/,
    ar: (m) => `${m[1] === 'bonus' ? 'بونص' : 'خصم'} ${m[2]} لـ ${m[3]} عن شهر ${m[4]}: ${BONUS[m[5]] || m[5]}`,
  },
  {
    // bonus 200 + green point for Mona (2026-10): approved
    re: /^(bonus|deduction) (\d+) \+ (\w+) point for (.+) \((\d{4}-\d{2})\)(?:: (\w+))?$/,
    ar: (m) => `${m[1] === 'bonus' ? 'بونص' : 'خصم'} ${m[2]} مع نقطة ${POINT[m[3]] || m[3]} لـ ${m[4]} عن شهر ${m[5]}${m[6] ? `: ${BONUS[m[6]] || m[6]}` : ''}`,
  },
  {
    // Opinion about Sara on 2026-11-04: deduct 100 of 300
    re: /^Opinion about (.+) on (\d{4}-\d{2}-\d{2}): deduct (\d+) of (\d+)$/,
    ar: (m) => `رأي المدير عن ${m[1]} يوم ${m[2]}: خصم ${m[3]} من ${m[4]}`,
  },
  {
    // Decision about Sara on 2026-11-04: deduct 100 of 300 (without the manager opinion)
    re: /^Decision about (.+) on (\d{4}-\d{2}-\d{2}): deduct (\d+) of (\d+)( \(without the manager opinion\))?$/,
    ar: (m) => `قرّر خصم ${m[3]} من ${m[4]} على ${m[1]} يوم ${m[2]}${m[5] ? ' (من غير رأي المدير)' : ''}`,
  },
  {
    // Approved objection of Sara (2026-10-16)
    re: /^(Approved|Rejected|Accepted and sent to the owner) objection of (.+) \((\d{4}-\d{2}-\d{2})\)$/,
    ar: (m) => `${m[1] === 'Approved' ? 'وافق على' : m[1] === 'Rejected' ? 'رفض' : 'قبل وحوّل للمالك'} اعتراض ${m[2]} على خصم ${m[3]}`,
  },
  {
    // Mona accepted the photo notice (version 1)
    re: /^(.+) accepted the photo notice \(version (\d+)\)$/,
    ar: (m) => `${m[1]} وافق على إشعار التصوير (نسخة ${m[2]})`,
  },
  {
    // Owner set companyId and hireDate of Mona
    re: /^Owner set (.+) of (.+)$/,
    ar: (m) => `المالك كتب ${m[1].split(' and ').map((f) => FIELD[f] || f).join(' و')} لـ ${m[2]}`,
  },
  {
    // Asked for overtime until 19:00
    re: /^Asked for overtime until (\d{2}:\d{2})$/,
    ar: (m) => `طلب أوفر تايم لحد الساعة ${m[1]}`,
  },
  {
    // Cancelled the overtime of Mona (2026-11-03)
    re: /^Cancelled the overtime of (.+) \((\d{4}-\d{2}-\d{2})\)$/,
    ar: (m) => `أوقف أوفر تايم ${m[1]} يوم ${m[2]}`,
  },
  {
    // Overtime of Mona on 2026-11-03 ended at 19:00: 120 minutes
    re: /^Overtime of (.+) on (\d{4}-\d{2}-\d{2}) ended at (\d{2}:\d{2}): (\d+) minutes$/,
    ar: (m) => `انتهى أوفر تايم ${m[1]} يوم ${m[2]} الساعة ${m[3]}: ${m[4]} دقيقة`,
  },
  {
    // Overtime of Mona on 2026-11-03 was cancelled: no confirmation. Paid 90 minutes
    re: /^Overtime of (.+) on (\d{4}-\d{2}-\d{2}) was cancelled: no confirmation\. Paid (\d+) minutes$/,
    ar: (m) => `اتلغى أوفر تايم ${m[1]} يوم ${m[2]} لأنه ماأكّدش إنه لسه شغال. اتحسب له ${m[3]} دقيقة`,
  },
  {
    // Accepted the remote work proof of Mona (2026-11-10)
    re: /^(Accepted|Rejected) the remote work proof of (.+) \((\d{4}-\d{2}-\d{2})\)$/,
    ar: (m) => `${m[1] === 'Accepted' ? 'قبل' : 'رفض'} إثبات شغل ${m[2]} عن بُعد يوم ${m[3]}`,
  },
  {
    // Asked to work remotely on 2026-11-10
    re: /^Asked to work remotely on (\d{4}-\d{2}-\d{2})$/,
    ar: (m) => `طلب شغل عن بُعد يوم ${m[1]}`,
  },
  {
    // Sent the remote work report of 2026-11-10
    re: /^Sent the remote work report of (\d{4}-\d{2}-\d{2})$/,
    ar: (m) => `بعت تقرير الشغل عن بُعد ليوم ${m[1]}`,
  },
  {
    // Approved remote work of Mona (2026-11-10)
    re: /^(Approved|Rejected) remote work of (.+) \((\d{4}-\d{2}-\d{2})\)$/,
    ar: (m) => `${m[1] === 'Approved' ? 'وافق على' : 'رفض'} شغل ${m[2]} عن بُعد يوم ${m[3]}`,
  },
  {
    // Cancelled the deduction of Sara Mahmoud on 2026-10-16
    re: /^Cancelled the deduction of (.+) on (\d{4}-\d{2}-\d{2})$/,
    ar: (m) => `ألغى خصم ${m[1]} يوم ${m[2]}`,
  },
  {
    // Approved loan of 3000 for Mona (6 months)
    re: /^(Approved|Rejected) loan of (\d+) for (.+) \((\d+) months\)$/,
    ar: (m) => `${m[1] === 'Approved' ? 'وافق على' : 'رفض'} سلفة ${m[2]} لـ ${m[3]} على ${m[4]} شهر`,
  },
  {
    // Added attendance of Mona on 2026-10-25: in 09:00, out 17:00, late (reason)
    re: /^(Added|Changed) attendance of (.+) on (\d{4}-\d{2}-\d{2}): in (\d{2}:\d{2})(?:, out (\d{2}:\d{2}))?, (\w+) \((.*)\)$/,
    ar: (m) => `${m[1] === 'Added' ? 'أضاف' : 'عدّل'} حضور ${m[2]} يوم ${m[3]}: دخول ${m[4]}${m[5] ? `، خروج ${m[5]}` : ''}، ${STATUS[m[6]] || m[6]} (${m[7]})`,
  },
  {
    // Approved permission of Mona (2026-10-25 10:00-12:00)
    re: /^(Approved|Rejected) permission of (.+) \((\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})-(\d{2}:\d{2})\)$/,
    ar: (m) => `${m[1] === 'Approved' ? 'وافق على' : 'رفض'} إذن ${m[2]} (${m[3]} من ${m[4]} إلى ${m[5]})`,
  },
  {
    // Approved leave of Mona (2026-10-24)
    re: /^(Approved|Rejected) leave of (.+) \((.+)\)$/,
    ar: (m) => `${m[1] === 'Approved' ? 'وافق على' : 'رفض'} إجازة ${m[2]} (${m[3]})`,
  },
  {
    // Added holiday Eid on 2026-10-21
    re: /^(Added|Removed) holiday (.+) on (\d{4}-\d{2}-\d{2})$/,
    ar: (m) => `${m[1] === 'Added' ? 'أضاف' : 'حذف'} إجازة رسمية ${m[2]} يوم ${m[3]}`,
  },
  {
    // Created account for Salma Mohamed (salma@company.com)
    re: /^Created account for (.+) \((.+)\)$/,
    ar: (m) => `أنشأ حساب ${m[1]} (${m[2]})`,
  },
  {
    // Updated Mona Said: department changed, account enabled
    re: /^Updated (.+?): (.+)$/,
    ar: (m) => `عدّل ${m[1]}: ${m[2].split(', ').map(change).join('، ')}`,
  },
  {
    // Created department Sales  /  Created department Sales with manager Ahmed Ali
    re: /^Created department (.+?)(?: with manager (.+))?$/,
    ar: (m) => `أنشأ قسم ${m[1]}${m[2] ? ` والمسؤول ${m[2]}` : ''}`,
  },
  {
    // Department Sales: renamed from Shop, manager is now Ahmed Ali
    re: /^Department (.+?): (renamed from .+|manager is now .+|manager removed)$/,
    ar: (m) => `القسم ${m[1]}: ${m[2].split(/, (?=renamed from |manager is now |manager removed)/).map((c) => {
      const r = c.match(/^renamed from (.+)$/);
      if (r) return `اتغيّر اسمه من ${r[1]}`;
      const g = c.match(/^manager is now (.+)$/);
      if (g) return `المسؤول الآن ${g[1]}`;
      return 'اتشال المسؤول';
    }).join('، ')}`,
  },
  {
    re: /^Deleted department (.+)$/,
    ar: (m) => `حذف قسم ${m[1]}`,
  },
  {
    // Mona changed own name, phone
    re: /^(.+) changed own (.+)$/,
    ar: (m) => `${m[1]} غيّر بياناته: ${m[2].split(', ').map((f) => FIELD[f] || f).join('، ')}`,
  },
  {
    // Reset the password of Mona (a temporary one was issued)
    re: /^Reset the password of (.+) \(a temporary one was issued\)$/,
    ar: (m) => `أعاد ضبط كلمة سر ${m[1]} (اتعملت له كلمة مؤقتة)`,
  },
  {
    // Set the check-out of Mona on 2026-11-03 to 17:00 (forgot to check out)
    re: /^Set the check-out of (.+) on (\d{4}-\d{2}-\d{2}) to (\d{2}:\d{2}) \(forgot to check out\)$/,
    ar: (m) => `سجّل انصراف ${m[1]} يوم ${m[2]} الساعة ${m[3]} (نسي يسجّل)`,
  },
  {
    // Mona asked to correct 2026-11-03
    re: /^(.+) asked to correct (\d{4}-\d{2}-\d{2})$/,
    ar: (m) => `${m[1]} طلب تصحيح حضور يوم ${m[2]}`,
  },
  {
    // Ahmed approved the correction request of Mona for 2026-11-03
    re: /^(.+) (approved|rejected) the correction request of (.+) for (\d{4}-\d{2}-\d{2})$/,
    ar: (m) => `${m[1]} ${m[2] === 'approved' ? 'وافق على' : 'رفض'} طلب تصحيح حضور ${m[3]} ليوم ${m[4]}`,
  },
  {
    // Change request about Sara on 2026-11-04: from 100 to 50
    re: /^Change request about (.+) on (\d{4}-\d{2}-\d{2}): from (\d+) to (\d+)$/,
    ar: (m) => `طلب تعديل خصم ${m[1]} يوم ${m[2]}: من ${m[3]} إلى ${m[4]}`,
  },
  {
    // Accepted the change request about Sara on 2026-11-04: now 50
    re: /^(Accepted|Rejected) the change request about (.*) on (\d{4}-\d{2}-\d{2})(?:: now (\d+))?$/,
    ar: (m) => `${m[1] === 'Accepted' ? 'قبل' : 'رفض'} طلب تعديل خصم ${m[2]} يوم ${m[3]}${m[4] ? `: بقى ${m[4]}` : ''}`,
  },
  {
    // Deleted all the data of Mona (120 records)
    re: /^Deleted all the data of (.+) \((\d+) records\)$/,
    ar: (m) => `مسح كل بيانات ${m[1]} (${m[2]} سجل)`,
  },
  {
    // Mona sent a message to the owner
    re: /^(.+) sent a message to the (owner|manager)$/,
    ar: (m) => `${m[1]} بعت رسالة ${m[2] === 'owner' ? 'للمالك' : 'للمسؤول'}`,
  },
  {
    re: /^(.+) replied to a message$/,
    ar: (m) => `${m[1]} ردّ على رسالة`,
  },
  {
    // Added 3 holiday day(s): Eid 2026-10-21, Eid 2026-10-22
    re: /^Added (\d+) holiday day\(s\): (.+)$/,
    ar: (m) => `أضاف ${m[1]} يوم إجازة رسمية: ${m[2]}`,
  },
  {
    // Changed the absence ratios: notice 10%, warning 20%
    re: /^Changed the absence ratios: notice (\d+)%, warning (\d+)%$/,
    ar: (m) => `عدّل نسب الغياب: تنبيه ${m[1]}%، إنذار ${m[2]}%`,
  },
  {
    // Sent a warning to Mona: absent 3 of 22 days (14%)
    re: /^Sent a (\w+) to (.+): absent (\d+) of (\d+) days \((\d+)%\)$/,
    ar: (m) => `بعت ${m[1] === 'warning' ? 'إنذار' : m[1] === 'notice' ? 'تنبيه' : m[1]} لـ ${m[2]}: غاب ${m[3]} من ${m[4]} يوم (${m[5]}%)`,
  },
  {
    // Automatic check-out for Mona on 2026-11-03 at 17:00
    re: /^Automatic check-out for (.+) on (\d{4}-\d{2}-\d{2}) at (\d{2}:\d{2})$/,
    ar: (m) => `انصراف تلقائي لـ ${m[1]} يوم ${m[2]} الساعة ${m[3]}`,
  },
  {
    re: /^Changed the attendance rules$/,
    ar: () => 'عدّل قواعد الحضور',
  },
  {
    // Closed 2026-09: net 10099, installments 0
    re: /^Closed (\d{4}-\d{2}): net (-?\d+), installments (\d+)$/,
    ar: (m) => `أقفل شهر ${m[1]}: الصافي ${m[2]}، الأقساط ${m[3]}`,
  },
  {
    // Reopened 2026-09
    re: /^Reopened (\d{4}-\d{2})$/,
    ar: (m) => `أعاد فتح شهر ${m[1]}`,
  },
];

export function auditText(entry, lang) {
  if (lang !== 'ar') return entry.text;
  for (const rule of RULES) {
    const m = entry.text.match(rule.re);
    if (m) return rule.ar(m);
  }
  return entry.text;
}