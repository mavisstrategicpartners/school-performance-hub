import { beforeAll, describe, expect, it } from "vitest";

import type { Prisma } from "@/generated/prisma/client";
import { createClass } from "@/server/db/class";
import { assignClassSubject } from "@/server/db/classSubject";
import { prisma } from "@/server/db/client";
import {
  archiveTopic,
  createTopic,
  listManageableSubjects,
  listTopics,
} from "@/server/db/curriculumTopic";
import { createDepartment } from "@/server/db/department";
import { createGrade } from "@/server/db/grade";
import {
  addPacingNote,
  getDepartmentPacing,
  getMyPacing,
  getPacingDetail,
} from "@/server/db/pacing";
import { createSubject } from "@/server/db/subject";
import { createTerm } from "@/server/db/term";
import { createPeriod } from "@/server/db/timetablePeriod";
import { createSlot } from "@/server/db/timetableSlot";

import { addMember, schoolWithAdmin } from "../helpers/fixtures";

type Member = Awaited<ReturnType<typeof addMember>>;
let A: Awaited<ReturnType<typeof schoolWithAdmin>>;
let B: Awaited<ReturnType<typeof schoolWithAdmin>>;
let teacher: Member, hod: Member, principal: Member;
const id = {} as Record<string, string>;

// The term starts on a Wednesday; Monday 25 Jan 2027 is week 3 (weeks run Monday to Sunday).
const MONDAY_WEEK_3 = new Date("2027-01-25T08:00:00Z");

const topic = (over: Partial<Record<string, string | number>> = {}) => ({
  termId: id.term,
  subjectId: id.maths,
  gradeId: id.grade,
  week: 1,
  title: "Statistics",
  ...over,
});

beforeAll(async () => {
  A = await schoolWithAdmin("CUR-A");
  B = await schoolWithAdmin("CUR-B");
  [teacher, hod, principal] = await Promise.all([
    addMember(A.session, "teacher"),
    addMember(A.session, "hod"),
    addMember(A.session, "principal"),
  ]);
  const s = A.session;
  id.grade = (await createGrade(s, { name: "Grade 10", sortOrder: 10 })).id;
  const sciences = await createDepartment(s, {
    name: "Sciences",
    hodMembershipId: hod.session.membershipId,
  });
  const languages = await createDepartment(s, { name: "Languages" });
  id.sciences = sciences.id;
  id.languages = languages.id;
  id.maths = (await createSubject(s, { name: "Mathematics", departmentId: sciences.id })).id;
  id.english = (await createSubject(s, { name: "English HL", departmentId: languages.id })).id;
  id.c1 = (await createClass(s, { name: "10A", gradeId: id.grade, academicYear: 2027 })).id;
  for (const subjectId of [id.maths, id.english]) {
    await assignClassSubject(s, {
      classId: id.c1,
      subjectId,
      teacherMembershipId: teacher.session.membershipId,
    });
  }
  id.term = (
    await createTerm(s, {
      academicYear: 2027,
      number: 1,
      name: "Term 1",
      startDate: "2027-01-13",
      endDate: "2027-03-26",
    })
  ).id;
  const p1 = await createPeriod(s, {
    name: "Period 1",
    sortOrder: 1,
    startTime: "07:45",
    endTime: "08:45",
  });
  const slot = (subjectId: string, day: "MONDAY" | "TUESDAY") =>
    createSlot(s, {
      termId: id.term,
      classId: id.c1,
      subjectId,
      teacherMembershipId: teacher.session.membershipId!,
      periodId: p1.id,
      day,
    });
  id.mathsSlot = (await slot(id.maths, "MONDAY")).id;
  id.englishSlot = (await slot(id.english, "TUESDAY")).id;
});

describe("topic entry", () => {
  it("lets the Admin manage every subject and an HOD only their department's", async () => {
    expect((await listManageableSubjects(A.session)).map((s) => s.id).sort()).toEqual(
      [id.maths, id.english].sort(),
    );
    expect((await listManageableSubjects(hod.session)).map((s) => s.id)).toEqual([id.maths]);
    expect(await listManageableSubjects(teacher.session)).toEqual([]);
    expect(await listManageableSubjects(principal.session)).toEqual([]);
  });

  it("an HOD adds a topic to their department, audited", async () => {
    const created = await createTopic(hod.session, topic({ title: "Data handling" }));
    expect(created).toMatchObject({ week: 1, sortOrder: 0, schoolId: A.school.id });
    const rows = await prisma.auditLog.findMany({
      where: { resourceType: "CurriculumTopic", resourceId: created.id },
    });
    expect(rows.map((r) => [r.action, r.actorUserId])).toEqual([
      ["curriculumTopic.create", hod.session.user.id],
    ]);
  });

  it("the Admin adds to any subject; the next topic in the same week goes after it", async () => {
    const english = await createTopic(A.session, topic({ subjectId: id.english, title: "Poetry" }));
    expect(english.subjectId).toBe(id.english);
    const second = await createTopic(A.session, topic({ title: "Measures of spread" }));
    expect(second.sortOrder).toBe(1);
  });

  it("refuses others: HOD outside their department, teacher, principal, another school", async () => {
    await expect(
      createTopic(hod.session, topic({ subjectId: id.english, title: "Essays" })),
    ).rejects.toThrow(/FORBIDDEN/);
    await expect(createTopic(teacher.session, topic({ title: "X1" }))).rejects.toThrow(/FORBIDDEN/);
    await expect(createTopic(principal.session, topic({ title: "X2" }))).rejects.toThrow(
      /FORBIDDEN/,
    );
    await expect(createTopic(B.session, topic({ title: "X3" }))).rejects.toThrow(/NOT_FOUND/);
  });

  it("rejects duplicates and weeks past the end of the term", async () => {
    await expect(createTopic(hod.session, topic({ title: "Data handling" }))).rejects.toMatchObject(
      { code: "P2002" },
    );
    await expect(createTopic(hod.session, topic({ week: 12, title: "Late" }))).rejects.toThrow(
      /has 11 weeks/,
    );
  });

  it("archives (never deletes) a topic, audited, and it leaves the list", async () => {
    const t = await createTopic(hod.session, topic({ week: 2, title: "To archive" }));
    await expect(archiveTopic(teacher.session, t.id)).rejects.toThrow(/FORBIDDEN/);
    await archiveTopic(hod.session, t.id);
    expect(await prisma.curriculumTopic.count({ where: { id: t.id } })).toBe(1);
    expect((await listTopics(teacher.session, id.term, id.maths)).map((x) => x.id)).not.toContain(
      t.id,
    );
    expect(
      await prisma.auditLog.count({
        where: { resourceId: t.id, action: "curriculumTopic.archive" },
      }),
    ).toBe(1);
  });
});

describe("my pacing", () => {
  beforeAll(async () => {
    // Maths, grade 10: weeks 1 (2 topics, created above), 2, 3 and 4. English: weeks 1 to 3.
    const maths2 = await createTopic(hod.session, topic({ week: 2, title: "Probability" }));
    const maths3 = await createTopic(hod.session, topic({ week: 3, title: "Venn diagrams" }));
    await createTopic(hod.session, topic({ week: 4, title: "Tree diagrams" }));
    await createTopic(A.session, topic({ subjectId: id.english, week: 2, title: "Novel" }));
    await createTopic(A.session, topic({ subjectId: id.english, week: 3, title: "Letters" }));

    // History before today: maths done for both week-1 topics and week 2; English not done once.
    const mathsTopics = await listTopics(teacher.session, id.term, id.maths);
    const week1 = mathsTopics.filter((t) => t.week === 1).map((t) => t.id);
    const record = (
      slotId: string,
      date: string,
      extra: Omit<
        Prisma.LessonRecordUncheckedCreateInput,
        "schoolId" | "slotId" | "date" | "recordedByMembershipId"
      >,
    ) =>
      prisma.lessonRecord.create({
        data: {
          schoolId: A.school.id,
          slotId,
          date: new Date(date),
          recordedByMembershipId: teacher.session.membershipId!,
          ...extra,
        },
      });
    await record(id.mathsSlot, "2027-01-14", { status: "done", topicId: week1[0] });
    await record(id.mathsSlot, "2027-01-15", { status: "done", topicId: week1[1] });
    await record(id.mathsSlot, "2027-01-18", { status: "done", topicId: maths2.id });
    await record(id.englishSlot, "2027-01-19", {
      status: "not_done",
      reason: "exam",
      recoveryDate: new Date("2027-01-21"),
    });
    id.maths3 = maths3.id;
  });

  it("shows Behind first, then On pace, with topics done vs expected", async () => {
    const { week, rows } = await getMyPacing(teacher.session, MONDAY_WEEK_3);
    expect(week).toBe(3);
    expect(rows.map((r) => [r.subjectName, r.pace, r.done, r.byLastWeek, r.byThisWeek])).toEqual([
      ["English HL", "behind", 0, 2, 3],
      ["Mathematics", "on_pace", 3, 3, 4],
    ]);
    expect(rows[0].notDone).toBe(1);
    expect(rows[1].nextTopic?.title).toBe("Venn diagrams");
  });

  it("is Ahead once more is done than planned up to this week", async () => {
    await prisma.lessonRecord.create({
      data: {
        schoolId: A.school.id,
        slotId: id.mathsSlot,
        date: new Date("2027-01-11"),
        recordedByMembershipId: teacher.session.membershipId!,
        status: "done",
        topicId: (await listTopics(teacher.session, id.term, id.maths)).find((t) => t.week === 4)!
          .id,
      },
    });
    await prisma.lessonRecord.create({
      data: {
        schoolId: A.school.id,
        slotId: id.mathsSlot,
        date: new Date("2027-01-12"),
        recordedByMembershipId: teacher.session.membershipId!,
        status: "done",
        topicId: id.maths3,
      },
    });
    const { rows } = await getMyPacing(teacher.session, MONDAY_WEEK_3);
    expect(rows.find((r) => r.subjectName === "Mathematics")).toMatchObject({
      pace: "ahead",
      done: 5,
    });
  });

  it("is never readable by the School Admin (G-19)", async () => {
    await expect(getMyPacing(A.session, MONDAY_WEEK_3)).rejects.toThrow(/FORBIDDEN/);
  });
});

// Continues from "my pacing": Maths 10A is Ahead (5 done); English 10A has nothing done with two
// weeks' topics due, so it is 2 weeks behind (red).
describe("HOD pacing dashboard and notes", () => {
  const T = MONDAY_WEEK_3;
  const cs = (classId: string, subjectId: string) =>
    prisma.classSubject.findFirstOrThrow({ where: { classId, subjectId } }).then((c) => c.id);

  beforeAll(async () => {
    // The HOD also teaches Maths in 10B: nothing done yet, so 2 weeks behind.
    id.c2 = (
      await createClass(A.session, { name: "10B", gradeId: id.grade, academicYear: 2027 })
    ).id;
    await assignClassSubject(A.session, {
      classId: id.c2,
      subjectId: id.maths,
      teacherMembershipId: hod.session.membershipId,
    });
    id.maths10A = await cs(id.c1, id.maths);
    id.maths10B = await cs(id.c2, id.maths);
    id.english10A = await cs(id.c1, id.english);
  });

  it("shows the HOD their department only, red first, never their own pacing to comment on", async () => {
    const { week, departments, rows } = await getDepartmentPacing(hod.session, undefined, T);
    expect(week).toBe(3);
    expect(departments.map((d) => d.id)).toEqual([id.sciences]);
    expect(rows.map((r) => [r.className, r.alert, r.weeksBehind, r.canComment])).toEqual([
      ["10B", "red", 2, false],
      ["10A", "green", 0, true],
    ]);
    expect(rows[0].teacherName).toBe(hod.session.user.name);
  });

  it("shows the Principal every department, and narrows to one on request", async () => {
    const all = await getDepartmentPacing(principal.session, undefined, T);
    expect(all.departments).toHaveLength(2);
    // Equal reds sort by teacher name: "Fictional hod" before "Fictional teacher".
    expect(all.rows.map((r) => [r.subjectName, r.className, r.alert])).toEqual([
      ["Mathematics", "10B", "red"],
      ["English HL", "10A", "red"],
      ["Mathematics", "10A", "green"],
    ]);
    const languages = await getDepartmentPacing(principal.session, id.languages, T);
    expect(languages.department?.id).toBe(id.languages);
    expect(languages.rows.map((r) => r.id)).toEqual([id.english10A]);
  });

  it("is refused to teachers and the School Admin (G-19)", async () => {
    await expect(getDepartmentPacing(teacher.session, undefined, T)).rejects.toThrow(/FORBIDDEN/);
    await expect(getDepartmentPacing(A.session, undefined, T)).rejects.toThrow(/FORBIDDEN/);
  });

  it("an HOD comments and acknowledges in their department, audited; never elsewhere or their own", async () => {
    const comment = await addPacingNote(
      hod.session,
      { classSubjectId: id.maths10A, kind: "comment", body: "Great progress, keep going." },
      T,
    );
    expect(comment).toMatchObject({ kind: "comment", week: 3, termId: id.term });
    const ack = await addPacingNote(
      hod.session,
      { classSubjectId: id.maths10A, kind: "acknowledgement" },
      T,
    );
    expect(ack.body).toBeNull();
    const actions = await prisma.auditLog.findMany({
      where: { resourceType: "PacingNote", resourceId: { in: [comment.id, ack.id] } },
      orderBy: { createdAt: "asc" },
    });
    expect(actions.map((a) => [a.action, a.actorUserId])).toEqual([
      ["pacing.comment", hod.session.user.id],
      ["pacing.acknowledge", hod.session.user.id],
    ]);

    const on = (classSubjectId: string) => ({
      classSubjectId,
      kind: "comment" as const,
      body: "x",
    });
    await expect(addPacingNote(hod.session, on(id.english10A), T)).rejects.toThrow(/FORBIDDEN/);
    await expect(addPacingNote(hod.session, on(id.maths10B), T)).rejects.toThrow(/FORBIDDEN/);
    await expect(addPacingNote(teacher.session, on(id.maths10A), T)).rejects.toThrow(/FORBIDDEN/);
    await expect(addPacingNote(A.session, on(id.maths10A), T)).rejects.toThrow(/FORBIDDEN/);
    await expect(addPacingNote(B.session, on(id.maths10A), T)).rejects.toThrow(/NOT_FOUND/);
    await expect(
      addPacingNote(hod.session, { classSubjectId: id.maths10A, kind: "comment", body: " " }, T),
    ).rejects.toThrow(/Write a note first/);
  });

  it("the teacher responds on their own pacing once someone has commented", async () => {
    const respond = (classSubjectId: string) =>
      addPacingNote(
        teacher.session,
        { classSubjectId, kind: "response", body: "Catching up after exams." },
        T,
      );
    await expect(respond(id.english10A)).rejects.toThrow(/no comment to respond to/);
    await addPacingNote(
      principal.session,
      { classSubjectId: id.english10A, kind: "acknowledgement" },
      T,
    );
    const response = await respond(id.english10A);
    expect(response.authorMembershipId).toBe(teacher.session.membershipId);
    await expect(
      addPacingNote(
        hod.session,
        { classSubjectId: id.english10A, kind: "response", body: "Not mine" },
        T,
      ),
    ).rejects.toThrow(/FORBIDDEN/);

    const { rows } = await getDepartmentPacing(principal.session, id.languages, T);
    expect(rows[0].acknowledged?.author.id).toBe(principal.session.membershipId);
    expect(rows[0].notes.map((n) => n.kind)).toEqual(["acknowledgement", "response"]);
    const mine = await getMyPacing(teacher.session, T);
    expect(mine.rows.find((r) => r.id === id.english10A)?.notes).toHaveLength(2);
  });

  it("detail: the plan, lessons not done and who may write, for the teacher, HOD and Principal", async () => {
    const own = await getPacingDetail(teacher.session, id.english10A, T);
    expect(own.topics.map((t) => [t.title, t.doneOn])).toEqual([
      ["Poetry", null],
      ["Novel", null],
      ["Letters", null],
    ]);
    expect(own.missed).toEqual([expect.objectContaining({ date: "2027-01-19", reason: "exam" })]);
    expect(own.row).toMatchObject({ canRespond: true, canComment: false });

    const maths = await getPacingDetail(hod.session, id.maths10A, T);
    expect(maths.topics.filter((t) => t.doneOn).length).toBe(5);
    expect(maths.row).toMatchObject({ canComment: true, canRespond: false });
    expect((await getPacingDetail(principal.session, id.maths10B, T)).row?.canComment).toBe(true);

    await expect(getPacingDetail(hod.session, id.english10A, T)).rejects.toThrow(/FORBIDDEN/);
    await expect(getPacingDetail(A.session, id.maths10A, T)).rejects.toThrow(/FORBIDDEN/);
  });
});
