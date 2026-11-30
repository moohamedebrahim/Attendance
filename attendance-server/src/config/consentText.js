// The photo notice every employee must accept before his first check-in.
// Change the wording here and raise VERSION: everybody then accepts the new version once.
const VERSION = 1;

const TEXT = {
  ar: 'أنا الموظف أُقرّ بأن النظام يلتقط لي صورة في لحظة تسجيل الحضور، وأن الغرض منها التحقق من حضوري فقط. '
    + 'وتُحفظ الصورة في النظام ويطّلع عليها المالك ومدير قسمي. '
    + 'وأقرّ بأنني قرأت هذا الإشعار وفهمته، وأنني أوافق عليه بإرادتي، وأنه لا يحق لي لاحقًا الادعاء بأن صورتي أُخذت بدون علمي أو موافقتي.',
  en: 'I, the employee, acknowledge that the system takes my photo at the moment I check in, only to verify my attendance. '
    + 'The photo is stored in the system and can be seen by the owner and my department manager. '
    + 'I confirm that I have read and understood this notice, that I agree to it of my own free will, '
    + 'and that I cannot later claim my photo was taken without my knowledge or consent.',
};

module.exports = { VERSION, TEXT };