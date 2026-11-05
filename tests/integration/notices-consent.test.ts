import { beforeAll, describe, expect, it } from "vitest";

import { createClass } from "@/server/db/class";
import { prisma } from "@/server/db/client";
import {
  closeConsentRequest,
  getConsentRequestToManage,
  listConsentRequestsToManage,
  listMyConsentRequests,
  publishConsentRequest,
  recordConsent,
} from "@/server/db/consent";
import { createGrade } from "@/server/db/grade";
import { linkGuardian } from "@/server/db/guardianLink";
import { createLearnerProfile } from "@/server/db/learnerProfile";
import {
  acknowledgeNotice,
  getNoticeToManage,
  listMyNotices,
  listNoticesToManage,
  publishNotice,
  withdrawNotice,
} from "@/server/db/notice";

import { addLearnerAccount, addMember, schoolWithAdmin } from "../helpers/fixtures";

type Member = Awaited<ReturnType<typeof addMember>>;
let A: Awaited<ReturnType<typeof schoolWithAdmin>>;
let B: Awaited<ReturnType<typeof schoolWithAdmin>>;
let principal: Member, teacher: Member, parentA: Member, parentB: Member, parentC: Member;
let ama: Awaited<ReturnType<typeof addLearnerAccount>>;
const id = {} as Record<string, string>;

// Monday 9 Nov 2026, 10:00 in Johannesburg.
const NOW = new Date("2026-11-09T08:00:00Z");
const mid = (m: { session: { membershipId: string | null } }) => m.session.membershipId!;
const actions = async (resourceIds: string[]) =>
  (
    await prisma.auditLog.findMany({
      where: { schoolId: A.school.id, resourceId: { in: resourceIds } },
      orderBy: { createdAt: "asc" },
      select: { action: true },
    })
  ).map((a) => a.action);
const titles = async (m: { session: Member["session"] }) =>
  (await listMyNotices(m.session)).map((n) => n.title).sort();

beforeAll(async () => {
  A = await schoolWithAdmin("PP-A");
  B = await schoolWithAdmin("PP-B");
  [principal, teacher, parentA, parentB, parentC] = await Promise.all([
    addMember(A.session, "principal"),
    addMember(A.session, "teacher"),
    addMember(A.session, "parent"),
    addMember(A.session, "parent"),
    addMember(A.session, "parent"),
  ]);
  ama = await addLearnerAccount(A.school.id, A.school.slug);
  const s = A.session;
  id.g9 = (await createGrade(s, { name: "Grade 9", sortOrder: 9 })).id;
  id.g10 = (await createGrade(s, { name: "Grade 10", sortOrder: 10 })).id;
  id.gB = (await createGrade(B.session, { name: "Grade 9", sortOrder: 9 })).id;
  const c9a = (await createClass(s, { name: "9A", gradeId: id.g9, academicYear: 2027 })).id;
  const c10a = (await createClass(s, { name: "10A", gradeId: id.g10, academicYear: 2027 })).id;
  const enrol = (classId: string, n: string, first: string, membershipId?: string) =>
    createLearnerProfile(s, {
      classId,
      firstName: first,
      lastName: "Fictional",
      admissionNumber: n,
      membershipId,
    }).then((l) => l.id);
  id.ama = await enrol(c9a, "PP-1", "Ama", ama.membershipId);
  id.cebo = await enrol(c10a, "PP-2", "Cebo");
  // Ama has two guardians; Cebo one.
  await linkGuardian(s, { learnerId: id.ama, parentMembershipId: mid(parentA) });
  await linkGuardian(s, { learnerId: id.ama, parentMembershipId: mid(parentB) });
  await linkGuardian(s, { learnerId: id.cebo, parentMembershipId: mid(parentC) });
});

describe("notices: publishing (Principal, Admin only, G-05)", () => {
  it("publishes to an audience, optionally one grade; audited", async () => {
    const notice = (title: string, audience: "school" | "staff" | "parents" | "learners") => ({
      title,
      body: `${title}: details for the fictional school.`,
      audience,
    });
    const school = await publishNotice(
      principal.session,
      { ...notice("Sports day", "school"), requiresAck: true },
      NOW,
    );
    id.school = school.id;
    id.g9Parents = (
      await publishNotice(A.session, { ...notice("Grade 9 trip", "parents"), gradeId: id.g9 }, NOW)
    ).id;
    id.staff = (await publishNotice(principal.session, notice("Staff meeting", "staff"), NOW)).id;
    id.learners = (
      await publishNotice(principal.session, notice("Exam timetable", "learners"), NOW)
    ).id;
    expect(school).toMatchObject({ publishedAt: NOW, requiresAck: true, withdrawnAt: null });
    expect(await actions([school.id])).toEqual(["notice.publish"]);
  });

  it("nobody else publishes; a staff notice has no grade; the grade must be this school's", async () => {
    const input = {
      title: "Not allowed",
      body: "Should never publish.",
      audience: "school" as const,
    };
    await expect(publishNotice(teacher.session, input, NOW)).rejects.toThrow(/FORBIDDEN/);
    await expect(publishNotice(parentA.session, input, NOW)).rejects.toThrow(/FORBIDDEN/);
    await expect(
      publishNotice(principal.session, { ...input, audience: "staff", gradeId: id.g9 }, NOW),
    ).rejects.toThrow(/not staff notices/);
    await expect(
      publishNotice(principal.session, { ...input, audience: "parents", gradeId: id.gB }, NOW),
    ).rejects.toThrow(/NOT_FOUND/);
  });
});

describe("notices: reading, if targeted", () => {
  it("each member sees only the notices aimed at them", async () => {
    expect(await titles(parentA)).toEqual(["Grade 9 trip", "Sports day"]);
    expect(await titles(parentC)).toEqual(["Sports day"]); // Grade 10 child
    expect(await titles(ama)).toEqual(["Exam timetable", "Sports day"]);
    expect(await titles(teacher)).toEqual(["Sports day", "Staff meeting"]);
    expect(await titles(A)).toEqual(["Sports day", "Staff meeting"]);
    await expect(listMyNotices(B.session)).resolves.toEqual([]);
  });

  it("acknowledges once, only where asked and only if targeted; audited", async () => {
    const ack = await acknowledgeNotice(parentA.session, id.school);
    await expect(acknowledgeNotice(parentA.session, id.school)).rejects.toThrow(/already/);
    await expect(acknowledgeNotice(parentA.session, id.g9Parents)).rejects.toThrow(
      /doesn't ask for acknowledgement/,
    );
    await expect(acknowledgeNotice(parentC.session, id.g9Parents)).rejects.toThrow(/FORBIDDEN/);
    await expect(acknowledgeNotice(B.session, id.school)).rejects.toThrow(/NOT_FOUND/);
    expect(await actions([ack.id])).toEqual(["noticeAcknowledgement.create"]);
    const mine = (await listMyNotices(parentA.session)).find((n) => n.id === id.school)!;
    expect(mine.acknowledgedAt).not.toBeNull();
  });

  it("publishers see who has acknowledged and who hasn't; nobody else can", async () => {
    const { notices } = await listNoticesToManage(principal.session);
    // Staff (admin, principal, teacher), the three parents, and Ama's learner account.
    expect(notices.find((n) => n.id === id.school)).toMatchObject({
      acknowledged: 1,
      audienceSize: 7,
    });
    expect(notices.find((n) => n.id === id.staff)).toMatchObject({ audienceSize: null });
    const detail = await getNoticeToManage(A.session, id.school);
    expect(detail.acknowledgedBy).toHaveLength(1);
    expect(detail.waitingFor).toHaveLength(6);
    await expect(listNoticesToManage(teacher.session)).rejects.toThrow(/FORBIDDEN/);
    await expect(getNoticeToManage(parentA.session, id.school)).rejects.toThrow(/FORBIDDEN/);
    await expect(getNoticeToManage(B.session, id.school)).rejects.toThrow(/NOT_FOUND/);
  });

  it("a withdrawn notice disappears for its readers; withdrawn once; audited", async () => {
    await expect(withdrawNotice(teacher.session, id.g9Parents, NOW)).rejects.toThrow(/FORBIDDEN/);
    await withdrawNotice(principal.session, id.g9Parents, NOW);
    await expect(withdrawNotice(A.session, id.g9Parents, NOW)).rejects.toThrow(/already withdrawn/);
    expect(await titles(parentA)).toEqual(["Sports day"]);
    expect(await actions([id.g9Parents])).toEqual(["notice.publish", "notice.withdraw"]);
  });
});

describe("consent", () => {
  it("the Principal or Admin publishes a form, for a grade or the school; audited", async () => {
    const input = {
      title: "Museum trip",
      body: "Grade 9 visit to the fictional museum on Friday.",
      gradeId: id.g9,
      dueDate: "2026-11-13",
    };
    await expect(publishConsentRequest(teacher.session, input, NOW)).rejects.toThrow(/FORBIDDEN/);
    await expect(
      publishConsentRequest(principal.session, { ...input, dueDate: "2026-11-06" }, NOW),
    ).rejects.toThrow(/in the past/);
    id.trip = (await publishConsentRequest(principal.session, input, NOW)).id;
    id.g10Form = (
      await publishConsentRequest(
        A.session,
        { title: "Grade 10 photos", body: "Class photos for the yearbook.", gradeId: id.g10 },
        NOW,
      )
    ).id;
    expect(await actions([id.trip])).toEqual(["consentRequest.publish"]);
  });

  it("a parent sees only forms for their children's grades, one line per child", async () => {
    const [mine] = await listMyConsentRequests(parentA.session);
    expect(mine).toMatchObject({ title: "Museum trip", open: true, dueDate: "2026-11-13" });
    expect(mine.children.map((c) => [c.name, c.current])).toEqual([["Ama Fictional", null]]);
    expect((await listMyConsentRequests(parentC.session)).map((r) => r.title)).toEqual([
      "Grade 10 photos",
    ]);
    await expect(listMyConsentRequests(teacher.session)).rejects.toThrow(/FORBIDDEN/);
  });

  it("the latest answer from either guardian wins; the history stays", async () => {
    const answer = (m: Member, decision: "granted" | "denied" | "withdrawn") =>
      recordConsent(m.session, { requestId: id.trip, learnerId: id.ama, decision });
    const first = await answer(parentA, "granted");
    await expect(answer(parentA, "granted")).rejects.toThrow(/already the answer/);
    await answer(parentB, "denied");
    // Withdrawing needs a current "granted"; it's "denied" now.
    await expect(answer(parentA, "withdrawn")).rejects.toThrow(/Only consent that was given/);
    await answer(parentA, "granted");
    await answer(parentA, "withdrawn");
    const [mine] = await listMyConsentRequests(parentB.session);
    expect(mine.children[0].current).toBe("withdrawn");
    expect(mine.children[0].history.map((h) => h.decision)).toEqual([
      "granted",
      "denied",
      "granted",
      "withdrawn",
    ]);
    expect(await actions([first.id])).toEqual(["consent.granted"]);
  });

  it("only for a linked child, on a form for that child's grade", async () => {
    const input = { requestId: id.trip, learnerId: id.ama, decision: "granted" as const };
    await expect(recordConsent(parentC.session, input)).rejects.toThrow(/FORBIDDEN/);
    await expect(recordConsent(teacher.session, input)).rejects.toThrow(/FORBIDDEN/);
    await expect(recordConsent(A.session, input)).rejects.toThrow(/FORBIDDEN/);
    await expect(
      recordConsent(parentA.session, { ...input, requestId: id.g10Form }),
    ).rejects.toThrow(/isn't for this child's grade/);
    await expect(recordConsent(B.session, input)).rejects.toThrow(/NOT_FOUND/);
  });

  it("the Principal and Admin see every learner's current answer; nobody else does", async () => {
    const { requests } = await listConsentRequestsToManage(A.session);
    expect(requests.find((r) => r.id === id.trip)).toMatchObject({
      learners: 1,
      granted: 0,
      withdrawn: 1,
      noAnswer: 0,
    });
    expect(requests.find((r) => r.id === id.g10Form)).toMatchObject({ learners: 1, noAnswer: 1 });
    const detail = await getConsentRequestToManage(principal.session, id.trip);
    expect(detail.learners).toEqual([
      expect.objectContaining({ name: "Ama Fictional", decision: "withdrawn", className: "9A" }),
    ]);
    await expect(listConsentRequestsToManage(teacher.session)).rejects.toThrow(/FORBIDDEN/);
    await expect(getConsentRequestToManage(parentA.session, id.trip)).rejects.toThrow(/FORBIDDEN/);
  });

  it("closing stops new answers and keeps the old ones; audited", async () => {
    await closeConsentRequest(principal.session, id.trip, NOW);
    await expect(closeConsentRequest(A.session, id.trip, NOW)).rejects.toThrow(/already closed/);
    await expect(
      recordConsent(parentA.session, {
        requestId: id.trip,
        learnerId: id.ama,
        decision: "granted",
      }),
    ).rejects.toThrow(/closed/);
    const [mine] = await listMyConsentRequests(parentA.session);
    expect(mine).toMatchObject({ open: false });
    expect(mine.children[0].current).toBe("withdrawn");
    expect(await actions([id.trip])).toEqual(["consentRequest.publish", "consentRequest.close"]);
  });
});
