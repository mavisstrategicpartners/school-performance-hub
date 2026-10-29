// Relief rules, pure so they can be unit-tested (mvp-plan week 6). The data layer
// (src/server/db/relief.ts) loads one school day's facts and asks these functions.
//
// Statuses: a staff member with no StaffStatus row that day is present. Approved leave and duty
// both take a teacher away from their timetabled lessons.

export type StaffAvailability = "present" | "approved_leave" | "duty";

export const STAFF_STATUS_LABELS: Record<StaffAvailability, string> = {
  present: "Present",
  approved_leave: "Approved leave",
  duty: "Duty",
};

export const isAway = (status: StaffAvailability | undefined) =>
  status === "approved_leave" || status === "duty";

export type DaySlot = {
  id: string;
  periodId: string;
  teacherMembershipId: string;
  subjectId: string;
  departmentId: string;
};

export type DayRelief = {
  slotId: string;
  periodId: string;
  reliefMembershipId: string;
  status: "pending" | "confirmed";
};

export type Cover = "uncovered" | "pending" | "covered";

// Today's lessons whose teacher is away, with how they are covered: no relief → uncovered, relief
// awaiting the Admin's confirmation → pending, confirmed → covered. Lessons whose teacher is
// present are not listed.
export function lessonsNeedingCover<S extends DaySlot, R extends DayRelief>({
  slots,
  statusOf,
  reliefs,
}: {
  slots: readonly S[];
  statusOf: ReadonlyMap<string, StaffAvailability>;
  reliefs: readonly R[];
}) {
  return slots
    .filter((s) => isAway(statusOf.get(s.teacherMembershipId)))
    .map((slot) => {
      const relief = reliefs.find((r) => r.slotId === slot.id) ?? null;
      const cover: Cover = !relief
        ? "uncovered"
        : relief.status === "pending"
          ? "pending"
          : "covered";
      return { slot, relief, cover };
    });
}

export type StaffMember = {
  membershipId: string;
  name: string;
  role: string;
  /** Subjects and departments they teach (ClassSubject), for ranking. */
  subjectIds: readonly string[];
  departmentIds: readonly string[];
};

export type Suggestion = {
  membershipId: string;
  name: string;
  match: "subject" | "department" | "other";
  reliefsToday: number;
  lessonsToday: number;
};

// Teachers free to cover `slot` today. Free means all of:
//   - role Teacher (role matrix v1.0: only Teachers mark "assigned relief slots"),
//   - not the lesson's own teacher,
//   - present today (no status, or "present"),
//   - no timetabled lesson of their own in the same period that day,
//   - no relief already assigned (pending or confirmed) in the same period that day.
// Best first: teaches the same subject, then the same department, then anyone; within those, the
// fewest reliefs today (to share the load), then the fewest lessons today, then by name.
export function suggestFreeTeachers({
  slot,
  staff,
  statusOf,
  daySlots,
  reliefs,
}: {
  slot: DaySlot;
  staff: readonly StaffMember[];
  statusOf: ReadonlyMap<string, StaffAvailability>;
  /** Every timetabled lesson in the school that day. */
  daySlots: readonly DaySlot[];
  /** Every relief assignment in the school that day. */
  reliefs: readonly DayRelief[];
}): Suggestion[] {
  const teachingThisPeriod = new Set(
    daySlots.filter((s) => s.periodId === slot.periodId).map((s) => s.teacherMembershipId),
  );
  const relievingThisPeriod = new Set(
    reliefs.filter((r) => r.periodId === slot.periodId).map((r) => r.reliefMembershipId),
  );
  const count = (values: readonly string[], id: string) => values.filter((v) => v === id).length;
  const lessons = daySlots.map((s) => s.teacherMembershipId);
  const reliefTeachers = reliefs.map((r) => r.reliefMembershipId);
  const RANK = { subject: 0, department: 1, other: 2 } as const;

  return staff
    .filter(
      (m) =>
        m.role === "teacher" &&
        m.membershipId !== slot.teacherMembershipId &&
        !isAway(statusOf.get(m.membershipId)) &&
        !teachingThisPeriod.has(m.membershipId) &&
        !relievingThisPeriod.has(m.membershipId),
    )
    .map((m): Suggestion => ({
      membershipId: m.membershipId,
      name: m.name,
      match: m.subjectIds.includes(slot.subjectId)
        ? "subject"
        : m.departmentIds.includes(slot.departmentId)
          ? "department"
          : "other",
      reliefsToday: count(reliefTeachers, m.membershipId),
      lessonsToday: count(lessons, m.membershipId),
    }))
    .sort(
      (a, b) =>
        RANK[a.match] - RANK[b.match] ||
        a.reliefsToday - b.reliefsToday ||
        a.lessonsToday - b.lessonsToday ||
        a.name.localeCompare(b.name),
    );
}
