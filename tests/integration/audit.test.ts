import { beforeAll, describe, expect, it } from "vitest";

import { audit } from "@/server/audit";
import { selectSchool } from "@/server/auth/flows";
import type { SessionContext } from "@/server/auth/types";
import { listAuditLog } from "@/server/db/auditLog";
import { createFirstAdminMembership, createSchool } from "@/server/db/bootstrap";
import { createClass, updateClass } from "@/server/db/class";
import { assignClassSubject } from "@/server/db/classSubject";
import { prisma } from "@/server/db/client";
import { createDepartment, updateDepartment } from "@/server/db/department";
import { archiveGrade, createGrade, updateGrade } from "@/server/db/grade";
import { acceptInvitation, createInvitation, revokeInvitation } from "@/server/db/invitation";
import { changeMemberRole, setMemberStatus } from "@/server/db/membership";
import { updateSchoolSettings } from "@/server/db/school";
import { createSubject, updateSubject } from "@/server/db/subject";
import { createTerm, updateTerm } from "@/server/db/term";

import { addMember, fictionalEmail, schoolWithAdmin, uid } from "../helpers/fixtures";

type Expect = {
  action: string;
  actorUserId: string | null;
  resourceType: string;
  resourceId?: string;
  hasBefore: boolean;
  hasAfter: boolean;
};

// Runs one write and asserts it produced exactly one AuditLog row in `schoolId`, with the
// expected actor, action, resource and before/after snapshots.
async function expectOneAuditRow<T>(
  schoolId: string,
  write: () => Promise<T>,
  expected: (result: T) => Expect,
) {
  const existing = await prisma.auditLog.findMany({ where: { schoolId }, select: { id: true } });
  const result = await write();
  const rows = await prisma.auditLog.findMany({
    where: { schoolId, id: { notIn: existing.map((e) => e.id) } },
  });
  const want = expected(result);
  expect(rows, `${want.action}: expected exactly one audit row`).toHaveLength(1);
  const [row] = rows;
  expect(row.schoolId).toBe(schoolId);
  expect(row.action).toBe(want.action);
  expect(row.actorUserId).toBe(want.actorUserId);
  expect(row.resourceType).toBe(want.resourceType);
  if (want.resourceId) expect(row.resourceId).toBe(want.resourceId);
  expect(row.before !== null, `${want.action}: before snapshot`).toBe(want.hasBefore);
  expect(row.after !== null, `${want.action}: after snapshot`).toBe(want.hasAfter);
  return result;
}

let A: Awaited<ReturnType<typeof schoolWithAdmin>>;
let s: SessionContext;
let actor: string;
const id = {} as Record<string, string>;

beforeAll(async () => {
  A = await schoolWithAdmin("Audit");
  s = A.session;
  actor = A.adminUserId;
});

describe("every write path writes exactly one audit row", () => {
  const school = () => A.school.id;

  it("grade create / update / archive", async () => {
    const g = await expectOneAuditRow(
      school(),
      () => createGrade(s, { name: "Grade 8", sortOrder: 8 }),
      (r) => ({
        action: "grade.create",
        actorUserId: actor,
        resourceType: "Grade",
        resourceId: r.id,
        hasBefore: false,
        hasAfter: true,
      }),
    );
    id.grade = g.id;
    await expectOneAuditRow(
      school(),
      () => updateGrade(s, g.id, { name: "Grade 8 (2027)" }),
      () => ({
        action: "grade.update",
        actorUserId: actor,
        resourceType: "Grade",
        resourceId: g.id,
        hasBefore: true,
        hasAfter: true,
      }),
    );
    const spare = await createGrade(s, { name: "Grade 9", sortOrder: 9 });
    await expectOneAuditRow(
      school(),
      () => archiveGrade(s, spare.id),
      () => ({
        action: "grade.archive",
        actorUserId: actor,
        resourceType: "Grade",
        resourceId: spare.id,
        hasBefore: true,
        hasAfter: true,
      }),
    );
  });

  it("department create / update", async () => {
    const d = await expectOneAuditRow(
      school(),
      () => createDepartment(s, { name: "Languages" }),
      (r) => ({
        action: "department.create",
        actorUserId: actor,
        resourceType: "Department",
        resourceId: r.id,
        hasBefore: false,
        hasAfter: true,
      }),
    );
    id.department = d.id;
    await expectOneAuditRow(
      school(),
      () => updateDepartment(s, d.id, { name: "Languages & Literature" }),
      () => ({
        action: "department.update",
        actorUserId: actor,
        resourceType: "Department",
        resourceId: d.id,
        hasBefore: true,
        hasAfter: true,
      }),
    );
  });

  it("subject create / update", async () => {
    const sub = await expectOneAuditRow(
      school(),
      () => createSubject(s, { name: "English HL", departmentId: id.department }),
      (r) => ({
        action: "subject.create",
        actorUserId: actor,
        resourceType: "Subject",
        resourceId: r.id,
        hasBefore: false,
        hasAfter: true,
      }),
    );
    id.subject = sub.id;
    await expectOneAuditRow(
      school(),
      () => updateSubject(s, sub.id, { code: "ENG" }),
      () => ({
        action: "subject.update",
        actorUserId: actor,
        resourceType: "Subject",
        resourceId: sub.id,
        hasBefore: true,
        hasAfter: true,
      }),
    );
  });

  it("class create / update", async () => {
    const c = await expectOneAuditRow(
      school(),
      () => createClass(s, { name: "8A", gradeId: id.grade, academicYear: 2027 }),
      (r) => ({
        action: "class.create",
        actorUserId: actor,
        resourceType: "Class",
        resourceId: r.id,
        hasBefore: false,
        hasAfter: true,
      }),
    );
    id.class = c.id;
    await expectOneAuditRow(
      school(),
      () => updateClass(s, c.id, { name: "8A1" }),
      () => ({
        action: "class.update",
        actorUserId: actor,
        resourceType: "Class",
        resourceId: c.id,
        hasBefore: true,
        hasAfter: true,
      }),
    );
  });

  it("term create / update", async () => {
    const term = {
      academicYear: 2027,
      number: 2,
      name: "Term 2",
      startDate: new Date("2027-04-07"),
      endDate: new Date("2027-06-25"),
    };
    const t = await expectOneAuditRow(
      school(),
      () => createTerm(s, term),
      (r) => ({
        action: "term.create",
        actorUserId: actor,
        resourceType: "Term",
        resourceId: r.id,
        hasBefore: false,
        hasAfter: true,
      }),
    );
    await expectOneAuditRow(
      school(),
      () => updateTerm(s, t.id, { ...term, name: "Term 2 (revised)" }),
      () => ({
        action: "term.update",
        actorUserId: actor,
        resourceType: "Term",
        resourceId: t.id,
        hasBefore: true,
        hasAfter: true,
      }),
    );
  });

  it("class-subject assign and re-assign", async () => {
    const teacher = await addMember(s, "teacher");
    const cs = await expectOneAuditRow(
      school(),
      () => assignClassSubject(s, { classId: id.class, subjectId: id.subject }),
      (r) => ({
        action: "classSubject.create",
        actorUserId: actor,
        resourceType: "ClassSubject",
        resourceId: r.id,
        hasBefore: false,
        hasAfter: true,
      }),
    );
    await expectOneAuditRow(
      school(),
      () =>
        assignClassSubject(s, {
          classId: id.class,
          subjectId: id.subject,
          teacherMembershipId: teacher.session.membershipId,
        }),
      () => ({
        action: "classSubject.update",
        actorUserId: actor,
        resourceType: "ClassSubject",
        resourceId: cs.id,
        hasBefore: true,
        hasAfter: true,
      }),
    );
  });

  it("invitation create, re-invite (supersedes, still one row) and revoke", async () => {
    const email = fictionalEmail("invitee");
    const first = await expectOneAuditRow(
      school(),
      () => createInvitation(s, { email, role: "teacher" }),
      (r) => ({
        action: "invitation.create",
        actorUserId: actor,
        resourceType: "Invitation",
        resourceId: r.invitation.id,
        hasBefore: false,
        hasAfter: true,
      }),
    );
    const second = await expectOneAuditRow(
      school(),
      () => createInvitation(s, { email, role: "hod" }),
      (r) => ({
        action: "invitation.create",
        actorUserId: actor,
        resourceType: "Invitation",
        resourceId: r.invitation.id,
        hasBefore: false,
        hasAfter: true,
      }),
    );
    const row = await prisma.auditLog.findFirstOrThrow({
      where: { resourceId: second.invitation.id },
    });
    expect(row.meta).toEqual({ canceledInvitationIds: [first.invitation.id] });
    await expectOneAuditRow(
      school(),
      () => revokeInvitation(s, second.invitation.id),
      () => ({
        action: "invitation.revoke",
        actorUserId: actor,
        resourceType: "Invitation",
        resourceId: second.invitation.id,
        hasBefore: true,
        hasAfter: true,
      }),
    );
  });

  it("invitation acceptance (actor = the invitee)", async () => {
    const email = fictionalEmail("accepter");
    const { invitation } = await createInvitation(s, { email, role: "parent" });
    const user = await prisma.user.create({ data: { name: "Fictional Parent", email } }); // test-only identity
    await expectOneAuditRow(
      school(),
      () => acceptInvitation({ invitationId: invitation.id, userId: user.id, userEmail: email }),
      () => ({
        action: "invitation.accept",
        actorUserId: user.id,
        resourceType: "Invitation",
        resourceId: invitation.id,
        hasBefore: true,
        hasAfter: true,
      }),
    );
  });

  it("role change, suspend and reactivate", async () => {
    const member = await addMember(s, "teacher");
    const mid = member.session.membershipId!;
    await expectOneAuditRow(
      school(),
      () => changeMemberRole(s, { membershipId: mid, role: "hod" }),
      () => ({
        action: "membership.role_change",
        actorUserId: actor,
        resourceType: "Membership",
        resourceId: mid,
        hasBefore: true,
        hasAfter: true,
      }),
    );
    await expectOneAuditRow(
      school(),
      () => setMemberStatus(s, mid, "suspended"),
      () => ({
        action: "membership.suspend",
        actorUserId: actor,
        resourceType: "Membership",
        resourceId: mid,
        hasBefore: true,
        hasAfter: true,
      }),
    );
    await expectOneAuditRow(
      school(),
      () => setMemberStatus(s, mid, "active"),
      () => ({
        action: "membership.reactivate",
        actorUserId: actor,
        resourceType: "Membership",
        resourceId: mid,
        hasBefore: true,
        hasAfter: true,
      }),
    );
  });

  it("school settings and school type change", async () => {
    await expectOneAuditRow(
      school(),
      () => updateSchoolSettings(s, { name: `Audit School ${uid()}` }),
      () => ({
        action: "school.update",
        actorUserId: actor,
        resourceType: "School",
        resourceId: school(),
        hasBefore: true,
        hasAfter: true,
      }),
    );
    await expectOneAuditRow(
      school(),
      () => updateSchoolSettings(s, { type: "PRIVATE" }),
      () => ({
        action: "school.type_change",
        actorUserId: actor,
        resourceType: "School",
        resourceId: school(),
        hasBefore: true,
        hasAfter: true,
      }),
    );
  });

  it("session school switch", async () => {
    await expectOneAuditRow(
      school(),
      () => selectSchool(s, school(), A.headers),
      () => ({
        action: "session.school_switch",
        actorUserId: actor,
        resourceType: "Session",
        hasBefore: true,
        hasAfter: true,
      }),
    );
  });

  it("bootstrap: school create and first admin membership (system actor)", async () => {
    const created = await createSchool({
      name: "Bootstrap Audit",
      slug: uid("boot-"),
      type: "PUBLIC",
    });
    const rows = await prisma.auditLog.findMany({ where: { schoolId: created.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      action: "school.create",
      actorUserId: null,
      meta: { system: "bootstrap" },
    });

    const user = await prisma.user.create({
      data: { name: "Fictional Admin", email: fictionalEmail("boot") },
    });
    await expectOneAuditRow(
      created.id,
      () => createFirstAdminMembership({ schoolId: created.id, userId: user.id }),
      (r) => ({
        action: "membership.create",
        actorUserId: null,
        resourceType: "Membership",
        resourceId: r.id,
        hasBefore: false,
        hasAfter: true,
      }),
    );
  });
});

describe("audit integrity", () => {
  it("a failed write leaves no audit row (same transaction)", async () => {
    const before = await prisma.auditLog.count({ where: { schoolId: A.school.id } });
    await createGrade(s, { name: "Duplicate Grade", sortOrder: 20 });
    await expect(createGrade(s, { name: "Duplicate Grade", sortOrder: 21 })).rejects.toThrow(); // unique (schoolId, name)
    expect(await prisma.auditLog.count({ where: { schoolId: A.school.id } })).toBe(before + 1);
  });

  it("redacts credentials from snapshots", async () => {
    const row = await prisma.$transaction((tx) =>
      audit(
        {
          session: s,
          action: "test.redaction",
          resource: { type: "Test" },
          after: { name: "ok", password: "hunter2", nested: { token: "abc", secret: "s" } },
        },
        tx,
      ),
    );
    expect(row.after).toEqual({
      name: "ok",
      password: "[redacted]",
      nested: { token: "[redacted]", secret: "[redacted]" },
    });
  });

  it("audit rows are tenant-scoped on read: no cross-school leakage", async () => {
    const other = await schoolWithAdmin("Other");
    await createGrade(other.session, { name: "Other Grade", sortOrder: 1 });

    const seenByA = await listAuditLog(s, { take: 500 });
    const seenByOther = await listAuditLog(other.session, { take: 500 });

    expect(seenByA.every((r) => r.schoolId === A.school.id)).toBe(true);
    expect(seenByOther.every((r) => r.schoolId === other.school.id)).toBe(true);
    expect(seenByA.some((r) => r.action === "grade.create" && r.schoolId === other.school.id)).toBe(
      false,
    );
  });

  it("only Principal and School Admin can read the audit log", async () => {
    const principal = await addMember(s, "principal");
    const teacher = await addMember(s, "teacher");
    await expect(listAuditLog(principal.session)).resolves.toBeInstanceOf(Array);
    await expect(listAuditLog(teacher.session)).rejects.toThrow(/FORBIDDEN/);
  });
});

// Week 10 hardening: Postgres now() is the transaction's start, so audit rows written in one
// transaction share createdAt and can't be ordered by it. AuditLog.seq orders them.
describe("audit order (AuditLog.seq)", () => {
  it("rows from one transaction share createdAt but are strictly ordered by seq", async () => {
    const { session, school } = await schoolWithAdmin("SEQ");
    const actions = ["seq.first", "seq.second", "seq.third"];
    await prisma.$transaction(async (tx) => {
      for (const action of actions) {
        await audit({ session, action, resource: { type: "SeqProbe" } }, tx);
      }
    });
    const rows = await prisma.auditLog.findMany({
      where: { schoolId: school.id, resourceType: "SeqProbe" },
      orderBy: { seq: "asc" },
      select: { action: true, createdAt: true, seq: true },
    });
    expect(rows.map((r) => r.action)).toEqual(actions);
    // The problem seq solves: one transaction, one timestamp.
    expect(new Set(rows.map((r) => r.createdAt.getTime())).size).toBe(1);
    expect(rows[0].seq < rows[1].seq && rows[1].seq < rows[2].seq).toBe(true);
  });

  it("a later transaction always gets a higher seq, and the log viewer reads in that order", async () => {
    const { session } = await schoolWithAdmin("SEQ2");
    for (const action of ["seq.a", "seq.b"]) {
      await prisma.$transaction((tx) =>
        audit({ session, action, resource: { type: "SeqProbe" } }, tx),
      );
    }
    const listed = (await listAuditLog(session, { resourceType: "SeqProbe" })).map((r) => r.action);
    expect(listed).toEqual(["seq.b", "seq.a"]); // newest first
  });
});
