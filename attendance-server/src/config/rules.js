// Company rules in one place. Change a number here and it applies everywhere.
module.exports = {
  graceMinutes: 10,          // up to 10 minutes late is still "on time"
  absentAfterMinutes: 60,    // more than 60 minutes late is "very late"

  lateDeduction: 50,         // late (11-60 minutes)
  veryLateDeduction: 300,    // more than 60 minutes late
  absentDeduction: 300,      // a working day with no check-in at all

  // "Very late" and absent days wait for a decision (the owner chooses the deduction, from 0 to the full amount).
  // It starts on this day; older days keep the automatic deduction they already had.
  decisionsFrom: '2026-11-03',
  decisionsWaitDays: 3,      // after this many days without the manager's opinion the owner may decide alone

  forgivenessPerMonth: 1,    // the first "late" day each month costs nothing

  earlyBonus: 25,            // bonus for arriving early
  earlyBonusMinutes: 60,     // "early" = at least 60 minutes before the shift starts (bonus + green point)

  managerLeaveMaxDays: 2,    // a department manager can decide leaves up to 2 working days; longer ones go to the owner
  maxBonus: 5000,            // the biggest bonus a manager can ask for in one rating
  annualLeaveDays: 21,       // working days of leave per employee per year (the owner can set a different number for one employee)

  permissionMinMinutes: 15,  // the shortest permission (short leave for a few hours)
  permissionMaxMinutes: 240, // the longest permission: 4 hours. For more, ask for a leave
  permissionsPerMonth: 3,    // how many permissions one employee can have per month (pending + approved)

  // Overtime (the owner turns the feature on in Settings)
  overtimeMinMinutes: 30,      // less overtime than this is not paid
  overtimeMaxHours: 3,         // the most overtime hours paid in one day
  overtimeRatePercent: 150,    // pay = the normal hourly pay x this percent
  overtimeGreenMinutes: 60,    // paid overtime of at least this many minutes also gives one green point that day
  overtimePingMinutes: 30,     // after this long without a confirmation the employee is asked "still working?"
  overtimeTimeoutMinutes: 60,  // after this long without a confirmation the overtime is cancelled

  // Commitment bonus: the highest tier the person reaches (the owner grants it from the Team page)
  commitmentBonuses: [
    { min: 95, amount: 200 },
    { min: 90, amount: 100 },
  ],

  // Points: greens cancel the others, every month starts from zero
  greensPerRed: 2,    // 2 green points cancel one red point (and its deduction)
  greensPerBlack: 6,  // 6 green points cancel one black point (and its deduction)

  // The report labels: at or above "good" = committed, at or above "average" = average, below = not committed
  commitmentLevels: { good: 90, average: 85 },
};