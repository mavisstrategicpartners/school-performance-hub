import { describe, expect, it } from "vitest";

import {
  type DayRelief,
  type DaySlot,
  type StaffAvailability,
  type StaffMember,
  lessonsNeedingCover,
  suggestFreeTeachers,
} from "@/server/services/relief";

// Fictional school day. Periods P1, P2. Departments: sci (maths, phys), lang (eng).
const slot = (id: string, periodId: string, teacher: string, subjectId = "maths"): DaySlot => ({
  id,
  periodId,
  teacherMembershipId: teacher,
  subjectId,
  departmentId: subjectId === "eng" ? "lang" : "sci",
});
const member = (
  membershipId: string,
  subjectIds: string[] = [],
  role = "teacher",
): StaffMember => ({
  membershipId,
  name: membershipId.toUpperCase(),
  role,
  subjectIds,
  departmentIds: [...new Set(subjectIds.map((s) => (s === "eng" ? "lang" : "sci")))],
});
const statuses = (entries: [string, StaffAvailability][] = []) => new Map(entries);

// The lesson to cover: Maths in P1, its teacher "absent" is on leave.
const toCover = slot("s-cover", "P1", "absent");

function suggest({
  staff,
  daySlots = [toCover],
  reliefs = [],
  statusOf = statuses([["absent", "approved_leave"]]),
}: {
  staff: StaffMember[];
  daySlots?: DaySlot[];
  reliefs?: DayRelief[];
  statusOf?: Map<string, StaffAvailability>;
}) {
  return suggestFreeTeachers({ slot: toCover, staff, statusOf, daySlots, reliefs }).map(
    (s) => s.membershipId,
  );
}

describe("suggestFreeTeachers", () => {
  it("suggests a present teacher with nothing in that period", () => {
    expect(suggest({ staff: [member("free")] })).toEqual(["free"]);
  });

  it("treats a teacher with no status recorded as present, and 'present' as present", () => {
    expect(
      suggest({
        staff: [member("none"), member("marked")],
        statusOf: statuses([
          ["absent", "approved_leave"],
          ["marked", "present"],
        ]),
      }).sort(),
    ).toEqual(["marked", "none"]);
  });

  it("never suggests a teacher on approved leave or duty", () => {
    expect(
      suggest({
        staff: [member("leave"), member("duty"), member("ok")],
        statusOf: statuses([
          ["absent", "approved_leave"],
          ["leave", "approved_leave"],
          ["duty", "duty"],
        ]),
      }),
    ).toEqual(["ok"]);
  });

  it("never suggests a teacher with their own lesson in the same period", () => {
    expect(
      suggest({
        staff: [member("busy"), member("ok")],
        daySlots: [toCover, slot("s2", "P1", "busy", "eng")],
      }),
    ).toEqual(["ok"]);
  });

  it("does suggest a teacher whose lessons that day are in other periods", () => {
    expect(
      suggest({ staff: [member("p2only")], daySlots: [toCover, slot("s2", "P2", "p2only")] }),
    ).toEqual(["p2only"]);
  });

  it("never suggests a teacher already relieving in that period, pending or confirmed", () => {
    const reliefs: DayRelief[] = [
      { slotId: "x1", periodId: "P1", reliefMembershipId: "pending", status: "pending" },
      { slotId: "x2", periodId: "P1", reliefMembershipId: "confirmed", status: "confirmed" },
      { slotId: "x3", periodId: "P2", reliefMembershipId: "otherPeriod", status: "confirmed" },
    ];
    expect(
      suggest({
        staff: [member("pending"), member("confirmed"), member("otherPeriod")],
        reliefs,
      }),
    ).toEqual(["otherPeriod"]);
  });

  it("never suggests the absent teacher themself, even if marked present by mistake", () => {
    expect(suggest({ staff: [member("absent"), member("ok")], statusOf: statuses() })).toEqual([
      "ok",
    ]);
  });

  it("suggests only Teachers: never an HOD, Principal or Admin (role matrix v1.0)", () => {
    expect(
      suggest({
        staff: [
          member("hod", ["maths"], "hod"),
          member("principal", [], "principal"),
          member("admin", [], "admin"),
          member("teacher"),
        ],
      }),
    ).toEqual(["teacher"]);
  });

  it("ranks same subject, then same department, then anyone else", () => {
    expect(
      suggest({
        staff: [member("anyone", ["eng"]), member("dept", ["phys"]), member("subject", ["maths"])],
      }),
    ).toEqual(["subject", "dept", "anyone"]);
  });

  it("within a rank, shares the load: fewest reliefs today, then fewest lessons, then name", () => {
    const daySlots = [toCover, slot("a1", "P2", "b"), slot("a2", "P2", "c")];
    const reliefs: DayRelief[] = [
      { slotId: "r1", periodId: "P2", reliefMembershipId: "a", status: "confirmed" },
    ];
    // a: 1 relief, 0 lessons; b: 0 reliefs, 1 lesson; c: same as b; d: 0 and 0.
    expect(
      suggest({ staff: [member("a"), member("c"), member("b"), member("d")], daySlots, reliefs }),
    ).toEqual(["d", "b", "c", "a"]);
  });

  it("reports why each was suggested", () => {
    const [s] = suggestFreeTeachers({
      slot: toCover,
      staff: [member("t", ["maths"])],
      statusOf: statuses([["absent", "duty"]]),
      daySlots: [toCover, slot("s2", "P2", "t")],
      reliefs: [],
    });
    expect(s).toEqual({
      membershipId: "t",
      name: "T",
      match: "subject",
      reliefsToday: 0,
      lessonsToday: 1,
    });
  });

  it("is empty when nobody is free", () => {
    expect(
      suggest({
        staff: [member("busy")],
        daySlots: [toCover, slot("s2", "P1", "busy")],
      }),
    ).toEqual([]);
  });
});

describe("lessonsNeedingCover", () => {
  const daySlots = [
    slot("s1", "P1", "leave"),
    slot("s2", "P2", "leave"),
    slot("s3", "P1", "duty"),
    slot("s4", "P1", "here"),
  ];
  const statusOf = statuses([
    ["leave", "approved_leave"],
    ["duty", "duty"],
    ["here", "present"],
  ]);

  it("lists only lessons whose teacher is on leave or duty, with how each is covered", () => {
    const reliefs: DayRelief[] = [
      { slotId: "s2", periodId: "P2", reliefMembershipId: "r1", status: "pending" },
      { slotId: "s3", periodId: "P1", reliefMembershipId: "r2", status: "confirmed" },
    ];
    expect(
      lessonsNeedingCover({ slots: daySlots, statusOf, reliefs }).map((l) => [l.slot.id, l.cover]),
    ).toEqual([
      ["s1", "uncovered"],
      ["s2", "pending"],
      ["s3", "covered"],
    ]);
  });

  it("is empty when everyone is present or has no status", () => {
    expect(lessonsNeedingCover({ slots: daySlots, statusOf: statuses(), reliefs: [] })).toEqual([]);
  });
});
