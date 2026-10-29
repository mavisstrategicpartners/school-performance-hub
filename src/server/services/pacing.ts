// The pacing rule, pure so it can be unit-tested. For one class and subject in a term:
//   done        distinct topics marked done for that class
//   byLastWeek  topics planned for the weeks before this one (should be finished by now)
//   byThisWeek  topics planned up to and including this week
// Behind: fewer done than byLastWeek. Ahead: more done than byThisWeek. Otherwise On pace, so a
// teacher midway through this week's topics is never "behind" for them.

export type Pace = "behind" | "on_pace" | "ahead";

export const PACE_LABELS: Record<Pace, string> = {
  behind: "Behind",
  on_pace: "On pace",
  ahead: "Ahead",
};

export function paceOf({
  done,
  byLastWeek,
  byThisWeek,
}: {
  done: number;
  byLastWeek: number;
  byThisWeek: number;
}): Pace {
  if (done < byLastWeek) return "behind";
  if (done > byThisWeek) return "ahead";
  return "on_pace";
}

// How many finished weeks (before this one) the class is behind: the number of weeks w < week
// whose plan, cumulatively (all topics planned for weeks 1..w), is more than the class has done.
// `plannedWeeks` holds the week of each planned topic. 0 exactly when paceOf() is not "behind".
export function weeksBehind({
  done,
  plannedWeeks,
  week,
}: {
  done: number;
  plannedWeeks: readonly number[];
  week: number;
}): number {
  let behind = 0;
  for (let w = 1; w < week; w++) {
    if (plannedWeeks.filter((p) => p <= w).length > done) behind++;
  }
  return behind;
}

// HOD alert levels (mvp-plan week 5). Thresholds are PROVISIONAL until MSP confirms them: amber at
// 1 week behind, red at 2 or more. Change them here only; the dashboard and tests read these.
export type Alert = "green" | "amber" | "red";

export const ALERT_THRESHOLDS = { amber: 1, red: 2 } as const;

export const ALERT_LABELS: Record<Alert, string> = {
  green: "Green",
  amber: "Amber",
  red: "Red",
};

export function alertOf(behind: number): Alert {
  if (behind >= ALERT_THRESHOLDS.red) return "red";
  if (behind >= ALERT_THRESHOLDS.amber) return "amber";
  return "green";
}

// "On pace", "Ahead", "1 week behind", "3 weeks behind": the second cue next to the colour.
export function paceSummary(pace: Pace, behind: number): string {
  if (pace !== "behind") return PACE_LABELS[pace];
  return `${behind} week${behind === 1 ? "" : "s"} behind`;
}
