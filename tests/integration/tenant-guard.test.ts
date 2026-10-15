import { describe, expect, it } from "vitest";

import { prisma } from "@/server/db/client";
import { listAuditLog } from "@/server/db/auditLog";

import { schoolWithAdmin, sessionFor, signInAs } from "../helpers/fixtures";

// B4: the compensating guard for nullable Session.activeSchoolId (G-11), exercised through real
// sessions and a real school-scoped query.
describe("requireActiveSchool wiring", () => {
  it("a school-scoped call throws ACTIVE_SCHOOL_REQUIRED when activeSchoolId is null", async () => {
    const { adminEmail } = await schoolWithAdmin();
    const fresh = await sessionFor(await signInAs(adminEmail)); // new session, no school chosen
    expect(fresh.activeSchoolId).toBeNull();

    await expect(listAuditLog(fresh)).rejects.toThrow("ACTIVE_SCHOOL_REQUIRED");
  });

  it("a session with activeSchoolId = School B cannot read School A rows", async () => {
    const a = await schoolWithAdmin("A");
    const b = await schoolWithAdmin("B");

    const seenByB = await listAuditLog(b.session);

    expect(seenByB.length).toBeGreaterThan(0);
    expect(seenByB.every((row) => row.schoolId === b.school.id)).toBe(true);
    expect(seenByB.some((row) => row.schoolId === a.school.id)).toBe(false);
  });
});

// The Week 1 database-level guarantee: a School B row cannot point at School A's parent row.
describe("composite tenant foreign keys (Week 1)", () => {
  it("rejects a School B class that references a School A grade", async () => {
    const a = await schoolWithAdmin("A");
    const b = await schoolWithAdmin("B");
    const gradeA = await prisma.grade.create({
      data: { schoolId: a.school.id, name: "Grade 10", sortOrder: 10 },
    });

    await expect(
      prisma.class.create({
        data: { schoolId: b.school.id, gradeId: gradeA.id, name: "10A", academicYear: 2027 },
      }),
    ).rejects.toThrow(/Class_schoolId_gradeId_fkey|Foreign key constraint/);
  });
});
