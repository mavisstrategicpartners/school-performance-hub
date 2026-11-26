import { beforeAll, describe, expect, it } from "vitest";

import * as appointment from "@/server/db/appointment";
import * as attendance from "@/server/db/attendance";
import * as auditLog from "@/server/db/auditLog";
import * as klass from "@/server/db/class";
import * as classSubject from "@/server/db/classSubject";
import { prisma } from "@/server/db/client";
import * as consent from "@/server/db/consent";
import * as curriculumTopic from "@/server/db/curriculumTopic";
import * as dashboard from "@/server/db/dashboard";
import * as department from "@/server/db/department";
import * as grade from "@/server/db/grade";
import * as guardianLink from "@/server/db/guardianLink";
import * as integration from "@/server/db/integration";
import * as invitation from "@/server/db/invitation";
import * as learnerProfile from "@/server/db/learnerProfile";
import * as lessonRecord from "@/server/db/lessonRecord";
import * as membership from "@/server/db/membership";
import * as message from "@/server/db/message";
import * as missedLesson from "@/server/db/missedLesson";
import * as notice from "@/server/db/notice";
import * as pacing from "@/server/db/pacing";
import * as platformAudit from "@/server/db/platformAudit";
import * as referral from "@/server/db/referral";
import * as relief from "@/server/db/relief";
import * as risk from "@/server/db/risk";
import * as school from "@/server/db/school";
import * as schoolRegistry from "@/server/db/schoolRegistry";
import * as subject from "@/server/db/subject";
import * as supportAccess from "@/server/db/supportAccess";
import * as systemAdmin from "@/server/db/systemAdmin";
import { ForbiddenError } from "@/server/db/tenant";
import * as term from "@/server/db/term";
import * as timetablePeriod from "@/server/db/timetablePeriod";
import * as timetableSlot from "@/server/db/timetableSlot";

import { addLearnerAccount, addMember, schoolWithAdmin } from "../helpers/fixtures";

// Week 10 hardening, safety invariant: a parent calling any staff-only data function gets
// nothing, enforced in the data layer (no page-level role check is involved here).
//
// REGISTRY classifies EVERY exported function in src/server/db/:
//   swept     called with a real parent session and real ids from this school; it must refuse
//             (ForbiddenError, whose message carries no data) or, where marked, return nothing
//   parent    built for parents (their own children, bookings, messages), or for any member and
//             carrying no personal data; probed below with another family's ids instead
//   internal  takes no session (helpers, auth flows, system jobs): no user can call it
// The guard test fails on any export that isn't in the registry, so a new data function can't
// slip past this sweep unclassified.

type Ctx = { s: Awaited<ReturnType<typeof addMember>>["session"]; id: Record<string, string> };
type Swept = { kind: "swept"; call: (c: Ctx) => Promise<unknown>; empty?: true };
type Entry = Swept | { kind: "parent" | "internal"; why: string };

const NOW = new Date("2027-02-08T09:00:00Z"); // Monday 11:00 in Johannesburg, term week 5

// Staff-only text planted in the fixture: none of it may ever reach the parent.
const SECRETS = {
  referralReason: "SECRET-referral-reason",
  referralLog: "SECRET-referral-log",
  caseResponse: "SECRET-case-response",
  pacingNote: "SECRET-pacing-note",
  staffStatus: "SECRET-staff-status",
  missedWork: "SECRET-missed-work",
  otherLearner: "Lerato",
};

const internal = (why: string): Entry => ({ kind: "internal", why });
const forParents = (why: string): Entry => ({ kind: "parent", why });
const swept = (call: Swept["call"], empty?: true): Entry => ({ kind: "swept", call, empty });

const REGISTRY: Record<string, Entry> = {
  "authAdapter.authDatabase": internal("Better Auth's database adapter, not a data function"),

  // actor: permission helpers, called by the data layer itself
  "actor.loadPlatformActor": internal("helper: builds the platform actor"),
  "actor.authorizePlatform": internal("helper: the platform permission check"),
  "actor.loadActor": internal("helper: builds the school actor"),
  "actor.learnerFacts": internal("helper: no session"),
  "actor.authorize": internal("helper: the school permission check"),

  "appointment.createSlot": swept(({ s }) =>
    appointment.createSlot(s, { date: "2027-02-10", startTime: "15:00", endTime: "15:15" }, NOW),
  ),
  "appointment.archiveSlot": swept(({ s, id }) => appointment.archiveSlot(s, id.meetingSlot, NOW)),
  "appointment.listMySlots": swept(({ s }) => appointment.listMySlots(s, NOW)),
  "appointment.listBookingOptions": forParents("their children's teachers' free slots"),
  "appointment.bookAppointment": forParents("books for a linked child"),
  "appointment.decideAppointment": swept(({ s, id }) =>
    appointment.decideAppointment(s, { appointmentId: id.appt, decision: "confirmed" }, NOW),
  ),
  "appointment.cancelAppointment": forParents("cancels their own booking"),
  "appointment.rescheduleAppointment": forParents("moves their own booking"),
  "appointment.listMyAppointments": forParents("their own bookings"),
  "appointment.listMyRecentMeetings": swept(({ s }) => appointment.listMyRecentMeetings(s, NOW)),
  "appointment.recordMeetingOutcome": swept(({ s, id }) =>
    appointment.recordMeetingOutcome(s, { appointmentId: id.appt, attendance: "attended" }, NOW),
  ),

  "attendance.listRegisterClasses": swept(({ s }) => attendance.listRegisterClasses(s), true),
  "attendance.getRegister": swept(({ s, id }) => attendance.getRegister(s, id.c9a, NOW)),
  "attendance.saveRegister": swept(({ s, id }) =>
    attendance.saveRegister(
      s,
      { classId: id.c9a, entries: [{ learnerId: id.ama, status: "present" }] },
      NOW,
    ),
  ),
  "attendance.recordMissedWork": swept(({ s, id }) =>
    attendance.recordMissedWork(
      s,
      { learnerId: id.ama, classSubjectId: id.cs, title: "Homework", dueDate: "2027-02-08" },
      NOW,
    ),
  ),
  "attendance.resolveMissedWork": swept(({ s, id }) =>
    attendance.resolveMissedWork(s, id.missedWork, NOW),
  ),

  "auditLog.insertAuditRow": internal("only src/server/audit.ts calls it, inside a write"),
  "auditLog.listAuditLog": swept(({ s }) => auditLog.listAuditLog(s)),

  "bootstrap.createSchool": internal("bootstrap script: no session"),
  "bootstrap.createFirstAdminMembership": internal("bootstrap script: no session"),

  "class.listClasses": swept(({ s }) => klass.listClasses(s)),
  "class.getClass": swept(({ s, id }) => klass.getClass(s, id.c9a)),
  "class.createClass": swept(({ s, id }) =>
    klass.createClass(s, { name: "9Z", gradeId: id.grade, academicYear: 2027 }),
  ),
  "class.updateClass": swept(({ s, id }) => klass.updateClass(s, id.c9a, { name: "9Q" })),

  "classSubject.listClassSubjects": swept(({ s }) => classSubject.listClassSubjects(s)),
  "classSubject.getClassSubject": swept(({ s, id }) => classSubject.getClassSubject(s, id.cs)),
  "classSubject.assignClassSubject": swept(({ s, id }) =>
    classSubject.assignClassSubject(s, { classId: id.c9b, subjectId: id.subject }),
  ),

  "consent.publishConsentRequest": swept(({ s }) =>
    consent.publishConsentRequest(s, { title: "Trip", body: "A fictional trip." }, NOW),
  ),
  "consent.closeConsentRequest": swept(({ s, id }) =>
    consent.closeConsentRequest(s, id.consentRequest, NOW),
  ),
  "consent.listConsentRequestsToManage": swept(({ s }) => consent.listConsentRequestsToManage(s)),
  "consent.getConsentRequestToManage": swept(({ s, id }) =>
    consent.getConsentRequestToManage(s, id.consentRequest),
  ),
  "consent.listMyConsentRequests": forParents("forms for their own children"),
  "consent.recordConsent": forParents("answers for a linked child"),

  "curriculumTopic.listManageableSubjects": swept(
    ({ s }) => curriculumTopic.listManageableSubjects(s),
    true,
  ),
  "curriculumTopic.listTopics": swept(({ s, id }) =>
    curriculumTopic.listTopics(s, id.term, id.subject),
  ),
  "curriculumTopic.createTopic": swept(({ s, id }) =>
    curriculumTopic.createTopic(s, {
      termId: id.term,
      subjectId: id.subject,
      gradeId: id.grade,
      week: 6,
      title: "Topic",
    }),
  ),
  "curriculumTopic.archiveTopic": swept(({ s, id }) => curriculumTopic.archiveTopic(s, id.topic)),

  "dashboard.getExceptions": swept(({ s }) => dashboard.getExceptions(s, NOW)),
  "dashboard.getTrends": swept(({ s }) => dashboard.getTrends(s, NOW)),
  "dashboard.exportExceptionsCsv": swept(({ s }) =>
    dashboard.exportExceptionsCsv(s, "referrals", NOW),
  ),

  "department.listDepartments": swept(({ s }) => department.listDepartments(s)),
  "department.getDepartment": swept(({ s, id }) => department.getDepartment(s, id.department)),
  "department.createDepartment": swept(({ s }) => department.createDepartment(s, { name: "X" })),
  "department.updateDepartment": swept(({ s, id }) =>
    department.updateDepartment(s, id.department, { name: "Y" }),
  ),

  "grade.listGrades": swept(({ s }) => grade.listGrades(s)),
  "grade.getGrade": swept(({ s, id }) => grade.getGrade(s, id.grade)),
  "grade.createGrade": swept(({ s }) => grade.createGrade(s, { name: "Grade 12", sortOrder: 12 })),
  "grade.updateGrade": swept(({ s, id }) => grade.updateGrade(s, id.grade, { name: "G" })),
  "grade.archiveGrade": swept(({ s, id }) => grade.archiveGrade(s, id.grade)),

  "guardianLink.linkGuardian": swept(({ s, id }) =>
    guardianLink.linkGuardian(s, { learnerId: id.lerato, parentMembershipId: id.parentMember }),
  ),
  "guardianLink.listGuardianLinks": swept(({ s }) => guardianLink.listGuardianLinks(s)),
  "guardianLink.listMyChildren": forParents("their own linked children"),

  "integration.listIntegrations": swept(({ s }) => integration.listIntegrations(s)),
  "integration.createIntegration": swept(({ s }) =>
    integration.createIntegration(s, { name: "X", category: "Y", status: "proposed" }),
  ),
  "integration.updateIntegration": swept(({ s, id }) =>
    integration.updateIntegration(s, id.integration, {
      name: "X",
      category: "Y",
      status: "proposed",
    }),
  ),
  "integration.archiveIntegration": swept(({ s, id }) =>
    integration.archiveIntegration(s, id.integration),
  ),
  "integration.unarchiveIntegration": swept(({ s, id }) =>
    integration.unarchiveIntegration(s, id.integration),
  ),

  "invitation.createInvitation": swept(({ s }) =>
    invitation.createInvitation(s, { email: "x@fictional.test", role: "teacher" }),
  ),
  "invitation.listInvitations": swept(({ s }) => invitation.listInvitations(s)),
  "invitation.revokeInvitation": swept(({ s, id }) => invitation.revokeInvitation(s, id.invite)),
  "invitation.inviteStaffToSchool": swept(({ s, id }) =>
    invitation.inviteStaffToSchool(s, id.school, { email: "y@fictional.test", role: "teacher" }),
  ),
  "invitation.inviteSystemAdmin": swept(({ s }) =>
    invitation.inviteSystemAdmin(s, { email: "z@fictional.test" }),
  ),
  "invitation.listPendingSystemAdminInvitations": swept(({ s }) =>
    invitation.listPendingSystemAdminInvitations(s),
  ),
  "invitation.listSchoolInvitationsForPlatform": swept(({ s, id }) =>
    invitation.listSchoolInvitationsForPlatform(s, id.school),
  ),
  "invitation.getInvitationForAcceptance": internal("invite link flow: no session, by token"),
  "invitation.acceptInvitation": internal("invite link flow: no session, by token"),

  "learnerProfile.listLearners": swept(({ s }) => learnerProfile.listLearners(s)),
  "learnerProfile.getLearnerProfile": forParents("a linked child's profile (matrix v1.0)"),
  "learnerProfile.createLearnerProfile": swept(({ s, id }) =>
    learnerProfile.createLearnerProfile(s, {
      classId: id.c9a,
      firstName: "New",
      lastName: "Learner",
      admissionNumber: "PS-99",
    }),
  ),
  "learnerProfile.updateLearnerProfile": swept(({ s, id }) =>
    learnerProfile.updateLearnerProfile(s, id.ama, { firstName: "Changed" }),
  ),

  "lessonRecord.schoolToday": internal("helper: no session"),
  "lessonRecord.getTodaysLessons": swept(({ s }) => lessonRecord.getTodaysLessons(s, NOW)),
  "lessonRecord.markLesson": swept(({ s, id }) =>
    lessonRecord.markLesson(s, { slotId: id.slot, status: "done" }, NOW),
  ),

  "links.assertSchoolMember": internal("helper: no session"),
  "links.assertInSchool": internal("helper: no session"),

  "membership.listMembers": swept(({ s }) => membership.listMembers(s)),
  "membership.changeMemberRole": swept(({ s, id }) =>
    membership.changeMemberRole(s, { membershipId: id.teacherMember, role: "hod" }),
  ),
  "membership.setMemberStatus": swept(({ s, id }) =>
    membership.setMemberStatus(s, id.teacherMember, "suspended"),
  ),
  "membership.findActiveMembership": internal("sign-in flow: by user id"),
  "membership.countMySchoolAccess": internal("sign-in flow: by user id"),
  "membership.listMySchools": internal("sign-in flow: the user's own schools"),

  "message.getOfficeHours": forParents("the school's office hours (shown to parents)"),
  "message.listMessageContacts": forParents("their children's teachers"),
  "message.sendNewMessage": forParents("writes to a linked child's teacher"),
  "message.replyToConversation": forParents("their own conversation"),
  "message.closeConversation": swept(({ s, id }) =>
    message.closeConversation(s, id.conversation, NOW),
  ),
  "message.listMyConversations": forParents("their own conversations"),
  "message.getConversation": forParents("their own conversation"),

  "missedLesson.getLearnerLessons": swept(({ s }) => missedLesson.getLearnerLessons(s, NOW)),
  "missedLesson.reportMissedLesson": swept(({ s, id }) =>
    missedLesson.reportMissedLesson(s, { slotId: id.slot }, NOW),
  ),
  "missedLesson.getMyCases": swept(({ s }) => missedLesson.getMyCases(s, NOW), true),
  "missedLesson.respondToCase": swept(({ s, id }) =>
    missedLesson.respondToCase(s, { caseId: id.case, body: "Response" }, NOW),
  ),
  "missedLesson.getVerificationQueue": swept(({ s }) => missedLesson.getVerificationQueue(s, NOW)),
  "missedLesson.decideCase": swept(({ s, id }) =>
    missedLesson.decideCase(s, { caseId: id.case, decision: "dismissed", note: "No" }, NOW),
  ),

  "notice.listMyNotices": forParents("notices aimed at them"),
  "notice.acknowledgeNotice": forParents("acknowledges a notice aimed at them"),
  "notice.publishNotice": swept(({ s }) =>
    notice.publishNotice(
      s,
      { title: "Notice", body: "Fictional notice.", audience: "school" },
      NOW,
    ),
  ),
  "notice.withdrawNotice": swept(({ s, id }) => notice.withdrawNotice(s, id.notice, NOW)),
  "notice.audienceMembers": internal("helper: no session"),
  "notice.listNoticesToManage": swept(({ s }) => notice.listNoticesToManage(s)),
  "notice.getNoticeToManage": swept(({ s, id }) => notice.getNoticeToManage(s, id.notice)),

  "notify.dispatchNotifications": internal("system job: no session"),

  "pacing.getMyPacing": swept(({ s }) => pacing.getMyPacing(s, NOW)),
  "pacing.getDepartmentPacing": swept(({ s }) => pacing.getDepartmentPacing(s, undefined, NOW)),
  "pacing.getPacingDetail": swept(({ s, id }) => pacing.getPacingDetail(s, id.cs, NOW)),
  "pacing.addPacingNote": swept(({ s, id }) =>
    pacing.addPacingNote(s, { classSubjectId: id.cs, kind: "comment", body: "Note" }, NOW),
  ),

  "parentView.getMyChildrenOverview": forParents("their own children: attendance and outcomes"),

  "platformAudit.listPlatformAudit": swept(({ s }) => platformAudit.listPlatformAudit(s)),
  "platformAudit.exportPlatformAuditCsv": swept(({ s }) => platformAudit.exportPlatformAuditCsv(s)),
  "platformAudit.recordPlatformSignIn": internal("sign-in flow: system admins only, no-op else"),
  "platformAudit.recordPlatformSignOut": internal("sign-out flow: system admins only, no-op else"),

  "referral.listReferralOwners": swept(({ s }) => referral.listReferralOwners(s)),
  "referral.getReferralDraft": swept(({ s, id }) =>
    referral.getReferralDraft(s, { source: "risk", learnerId: id.ama }, NOW),
  ),
  "referral.createReferral": swept(({ s, id }) =>
    referral.createReferral(
      s,
      {
        learnerId: id.ama,
        reason: "A parent referral",
        ownerMembershipId: id.teacherMember,
        dueDate: "2027-02-20",
      },
      NOW,
    ),
  ),
  "referral.listReferrals": swept(({ s }) => referral.listReferrals(s, {}, NOW)),
  "referral.getReferral": swept(({ s, id }) => referral.getReferral(s, id.referral, NOW)),
  "referral.addReferralEntry": swept(({ s, id }) =>
    referral.addReferralEntry(s, { referralId: id.referral, kind: "action", body: "Note" }),
  ),
  "referral.closeReferral": swept(({ s, id }) =>
    referral.closeReferral(s, { referralId: id.referral, outcome: "Closed by a parent" }, NOW),
  ),

  "relief.getReliefBoard": swept(({ s }) => relief.getReliefBoard(s, NOW)),
  "relief.setStaffStatus": swept(({ s, id }) =>
    relief.setStaffStatus(s, { membershipId: id.teacherMember, status: "duty" }, NOW),
  ),
  "relief.assignRelief": swept(({ s, id }) =>
    relief.assignRelief(s, { slotId: id.slot, reliefMembershipId: id.reliefMember }, NOW),
  ),
  "relief.confirmRelief": swept(({ s, id }) => relief.confirmRelief(s, id.relief, NOW)),
  "relief.declineRelief": swept(({ s, id }) => relief.declineRelief(s, id.relief, NOW)),

  "requireActiveSchool.requireActiveSchool": internal("helper: the active-school guard"),

  "risk.riskWindow": internal("helper: date arithmetic, no session"),
  "risk.getRiskList": swept(({ s }) => risk.getRiskList(s, {}, NOW)),
  "risk.getLearnerRisk": swept(({ s, id }) => risk.getLearnerRisk(s, id.ama, NOW)),

  "school.getActiveSchool": forParents("the school's name and settings for any member"),
  "school.updateSchoolSettings": swept(({ s }) =>
    school.updateSchoolSettings(s, { name: "Renamed by a parent" }),
  ),
  "school.assertCanEnterSchool": internal("sign-in flow: by user id"),
  "school.recordSchoolSwitch": internal("sign-in flow: audit of entering a school"),

  "schoolRegistry.getPlatformOverview": swept(({ s }) => schoolRegistry.getPlatformOverview(s)),
  "schoolRegistry.listAllSchools": swept(({ s }) => schoolRegistry.listAllSchools(s)),
  "schoolRegistry.getSchoolForPlatform": swept(({ s, id }) =>
    schoolRegistry.getSchoolForPlatform(s, id.school),
  ),
  "schoolRegistry.createSchoolAsSystemAdmin": swept(({ s }) =>
    schoolRegistry.createSchoolAsSystemAdmin(s, {
      name: "Parent School",
      type: "PUBLIC",
      firstAdminEmail: "a@fictional.test",
    }),
  ),
  "schoolRegistry.setSchoolStatus": swept(({ s, id }) =>
    schoolRegistry.setSchoolStatus(s, id.school, "suspended"),
  ),
  "schoolRegistry.archiveSchool": swept(({ s, id }) => schoolRegistry.archiveSchool(s, id.school)),

  "subject.listSubjects": swept(({ s }) => subject.listSubjects(s)),
  "subject.getSubject": swept(({ s, id }) => subject.getSubject(s, id.subject)),
  "subject.createSubject": swept(({ s, id }) =>
    subject.createSubject(s, { name: "Art", departmentId: id.department }),
  ),
  "subject.updateSubject": swept(({ s, id }) =>
    subject.updateSubject(s, id.subject, { name: "Maths 2" }),
  ),

  "supportAccess.endOpenSupportSessionsInTx": internal("helper: inside a platform write"),
  "supportAccess.resolveSupportForUser": internal("session resolution: by user id"),
  "supportAccess.enterSupport": swept(({ s, id }) =>
    supportAccess.enterSupport(s, {
      schoolId: id.school,
      reason: "A parent trying support mode",
      confirmed: true,
      durationMinutes: 30,
    }),
  ),
  "supportAccess.exitSupport": swept(({ s }) => supportAccess.exitSupport(s)),
  "supportAccess.recordSupportView": swept(
    ({ s }) => supportAccess.recordSupportView(s, "/system"),
    true,
  ),
  "supportAccess.listSupportSessions": swept(({ s }) => supportAccess.listSupportSessions(s)),

  "systemAdmin.systemAdminExists": internal("bootstrap script: no session"),
  "systemAdmin.grantFirstSystemAdmin": internal("bootstrap script: no session"),
  "systemAdmin.listSystemAdmins": swept(({ s }) => systemAdmin.listSystemAdmins(s)),
  "systemAdmin.revokeSystemAdmin": swept(({ s, id }) =>
    systemAdmin.revokeSystemAdmin(s, id.adminUser),
  ),

  "tenant.assertNotInSupport": internal("helper: the support-mode guard"),
  "tenant.tenant": internal("helper: the active-school guard"),

  "term.listTerms": swept(({ s }) => term.listTerms(s)),
  "term.getCurrentTerm": forParents("any member: the term's name and dates, no personal data"),
  "term.getTerm": swept(({ s, id }) => term.getTerm(s, id.term)),
  "term.createTerm": swept(({ s }) =>
    term.createTerm(s, {
      academicYear: 2027,
      number: 2,
      name: "Term 2",
      startDate: "2027-04-05",
      endDate: "2027-06-25",
    }),
  ),
  "term.updateTerm": swept(({ s, id }) =>
    term.updateTerm(s, id.term, {
      academicYear: 2027,
      number: 1,
      name: "Renamed",
      startDate: "2027-01-11",
      endDate: "2027-03-26",
    }),
  ),

  "timetablePeriod.listPeriods": swept(({ s }) => timetablePeriod.listPeriods(s)),
  "timetablePeriod.getPeriod": swept(({ s, id }) => timetablePeriod.getPeriod(s, id.period)),
  "timetablePeriod.createPeriod": swept(({ s }) =>
    timetablePeriod.createPeriod(s, {
      name: "Period 9",
      sortOrder: 9,
      startTime: "14:00",
      endTime: "14:45",
    }),
  ),
  "timetablePeriod.updatePeriod": swept(({ s, id }) =>
    timetablePeriod.updatePeriod(s, id.period, {
      name: "Period 1",
      sortOrder: 1,
      startTime: "07:40",
      endTime: "08:30",
    }),
  ),

  "timetableSlot.createSlot": swept(({ s, id }) =>
    timetableSlot.createSlot(s, {
      termId: id.term,
      classId: id.c9b,
      subjectId: id.subject,
      teacherMembershipId: id.teacherMember,
      periodId: id.period,
      day: "TUESDAY",
    }),
  ),
  "timetableSlot.updateSlot": swept(({ s, id }) =>
    timetableSlot.updateSlot(s, id.slot, {
      termId: id.term,
      classId: id.c9a,
      subjectId: id.subject,
      teacherMembershipId: id.teacherMember,
      periodId: id.period,
      day: "TUESDAY",
    }),
  ),
  "timetableSlot.getTimetableForClass": forParents("a linked child's class (G-16)"),
  "timetableSlot.getTimetableForTeacher": swept(({ s, id }) =>
    timetableSlot.getTimetableForTeacher(s, id.teacherMember, id.term),
  ),

  "user.findUserIdByEmail": internal("auth flow: by email"),
  "user.isSystemAdmin": internal("session resolution: by user id"),
};

// ─── Fixture: one school, with staff-only text planted everywhere ───

const ctx = { id: {} as Record<string, string> } as Ctx;

beforeAll(async () => {
  const A = await schoolWithAdmin("SWEEP");
  const mid = (m: { session: { membershipId: string | null } }) => m.session.membershipId!;
  const [principal, hod, teacher, reliefTeacher, parent] = await Promise.all([
    addMember(A.session, "principal"),
    addMember(A.session, "hod"),
    addMember(A.session, "teacher"),
    addMember(A.session, "teacher"),
    addMember(A.session, "parent"),
  ]);
  const reporter = await addLearnerAccount(A.school.id, A.school.slug);
  const s = A.session;
  const id = ctx.id;
  ctx.s = parent.session;
  Object.assign(id, {
    school: A.school.id,
    adminUser: A.adminUserId,
    parentMember: mid(parent),
    teacherMember: mid(teacher),
    hodMember: mid(hod),
    reliefMember: mid(reliefTeacher),
  });
  id.grade = (await grade.createGrade(s, { name: "Grade 9", sortOrder: 9 })).id;
  id.department = (
    await department.createDepartment(s, { name: "Sciences", hodMembershipId: mid(hod) })
  ).id;
  id.subject = (
    await subject.createSubject(s, { name: "Mathematics", departmentId: id.department })
  ).id;
  id.c9a = (await klass.createClass(s, { name: "9A", gradeId: id.grade, academicYear: 2027 })).id;
  id.c9b = (await klass.createClass(s, { name: "9B", gradeId: id.grade, academicYear: 2027 })).id;
  id.cs = (
    await classSubject.assignClassSubject(s, {
      classId: id.c9a,
      subjectId: id.subject,
      teacherMembershipId: mid(teacher),
    })
  ).id;
  id.term = (
    await term.createTerm(s, {
      academicYear: 2027,
      number: 1,
      name: "Term 1",
      startDate: "2027-01-11",
      endDate: "2027-03-26",
    })
  ).id;
  id.topic = (
    await curriculumTopic.createTopic(hod.session, {
      termId: id.term,
      subjectId: id.subject,
      gradeId: id.grade,
      week: 1,
      title: "Algebra",
    })
  ).id;
  id.period = (
    await timetablePeriod.createPeriod(s, {
      name: "Period 1",
      sortOrder: 1,
      startTime: "07:45",
      endTime: "08:30",
    })
  ).id;
  id.slot = (
    await timetableSlot.createSlot(s, {
      termId: id.term,
      classId: id.c9a,
      subjectId: id.subject,
      teacherMembershipId: mid(teacher),
      periodId: id.period,
      day: "MONDAY",
    })
  ).id;
  const enrol = (first: string, n: string, membershipId?: string) =>
    learnerProfile
      .createLearnerProfile(s, {
        classId: id.c9a,
        firstName: first,
        lastName: "Fictional",
        admissionNumber: n,
        membershipId,
      })
      .then((l) => l.id);
  id.ama = await enrol("Ama", "PS-1");
  id.lerato = await enrol(SECRETS.otherLearner, "PS-2", reporter.membershipId);
  await guardianLink.linkGuardian(s, { learnerId: id.ama, parentMembershipId: mid(parent) });

  // Staff-only text: referral reason and log, a case response, a pacing note, a staff status
  // note, missed work.
  id.referral = (
    await referral.createReferral(
      teacher.session,
      {
        learnerId: id.ama,
        reason: SECRETS.referralReason,
        ownerMembershipId: mid(teacher),
        dueDate: "2027-02-20",
      },
      NOW,
    )
  ).id;
  await referral.addReferralEntry(teacher.session, {
    referralId: id.referral,
    kind: "evidence",
    body: SECRETS.referralLog,
  });
  await missedLesson.reportMissedLesson(reporter.session, { slotId: id.slot }, NOW);
  id.case = (await prisma.missedLessonCase.findFirstOrThrow({ where: { slotId: id.slot } })).id;
  await missedLesson.respondToCase(
    teacher.session,
    { caseId: id.case, body: SECRETS.caseResponse },
    NOW,
  );
  await pacing.addPacingNote(
    hod.session,
    { classSubjectId: id.cs, kind: "comment", body: SECRETS.pacingNote },
    NOW,
  );
  await relief.setStaffStatus(
    principal.session,
    { membershipId: mid(teacher), status: "approved_leave", note: SECRETS.staffStatus },
    NOW,
  );
  id.relief = (
    await relief.assignRelief(
      principal.session,
      { slotId: id.slot, reliefMembershipId: mid(reliefTeacher) },
      NOW,
    )
  ).id;
  id.missedWork = (
    await attendance.recordMissedWork(
      teacher.session,
      {
        learnerId: id.ama,
        classSubjectId: id.cs,
        title: SECRETS.missedWork,
        dueDate: "2027-02-08",
      },
      NOW,
    )
  ).id;
  id.meetingSlot = (
    await appointment.createSlot(
      teacher.session,
      { date: "2027-02-10", startTime: "14:00", endTime: "14:15" },
      NOW,
    )
  ).id;
  id.appt = (
    await appointment.bookAppointment(
      parent.session,
      { slotId: id.meetingSlot, learnerId: id.ama, reason: "academic" },
      NOW,
    )
  ).id;
  id.notice = (
    await notice.publishNotice(
      principal.session,
      { title: "Staff only", body: "For staff.", audience: "staff" },
      NOW,
    )
  ).id;
  id.consentRequest = (
    await consent.publishConsentRequest(
      principal.session,
      { title: "Trip", body: "A fictional trip." },
      NOW,
    )
  ).id;
  id.conversation = (
    await message.sendNewMessage(
      parent.session,
      { learnerId: id.ama, staffMembershipId: mid(teacher), body: "Hello" },
      NOW,
    )
  ).conversationId;
  id.invite = (
    await invitation.createInvitation(s, { email: "invitee@fictional.test", role: "teacher" })
  ).invitation.id;
  id.integration = (
    await prisma.integration.create({
      data: { name: `Probe ${A.school.id}`, category: "Test", status: "proposed" },
    })
  ).id;
});

// ─── The sweep ──────────────────────────────────────────────

const leaks = (value: unknown) =>
  Object.values(SECRETS).filter((secret) => JSON.stringify(value ?? null).includes(secret));

const sweptEntries = Object.entries(REGISTRY).filter(
  (e): e is [string, Swept] => e[1].kind === "swept",
);

describe("a parent calling staff-only data functions gets nothing", () => {
  it.each(sweptEntries)("%s", async (_, entry) => {
    let result: unknown;
    let error: unknown;
    try {
      result = await entry.call(ctx);
    } catch (e) {
      error = e;
    }
    if (error) {
      // Refused: a ForbiddenError whose message names the action only, never data.
      expect(error).toBeInstanceOf(ForbiddenError);
      expect((error as Error).message).toMatch(/^FORBIDDEN(: [\w .()-]+)?$/);
      expect(leaks((error as Error).message)).toEqual([]);
    } else {
      // Not refused: only where the registry says it returns nothing (an empty list, or no
      // value at all for a no-op).
      expect(entry.empty, "returned a value instead of refusing").toBe(true);
      expect(result === undefined || (Array.isArray(result) && result.length === 0)).toBe(true);
    }
    expect(leaks(result)).toEqual([]);
  });

  it("parent-facing functions don't reach another family's child or staff-only text", async () => {
    const { s, id } = ctx;
    await expect(learnerProfile.getLearnerProfile(s, id.lerato)).rejects.toThrow(ForbiddenError);
    await expect(timetableSlot.getTimetableForClass(s, id.c9b, id.term)).rejects.toThrow(
      ForbiddenError,
    );
    const own = await Promise.all([
      (await import("@/server/db/parentView")).getMyChildrenOverview(s, NOW),
      appointment.listMyAppointments(s, NOW),
      appointment.listBookingOptions(s, NOW),
      consent.listMyConsentRequests(s),
      guardianLink.listMyChildren(s),
      message.listMessageContacts(s),
      message.listMyConversations(s, NOW),
      message.getConversation(s, id.conversation, NOW),
      notice.listMyNotices(s),
      learnerProfile.getLearnerProfile(s, id.ama),
    ]);
    expect(leaks(own)).toEqual([]);
  });
});

// ─── Guard: every data-layer export is classified ──────────

describe("every exported data function is classified", () => {
  const modules = import.meta.glob<Record<string, unknown>>(
    ["/src/server/db/*.ts", "!/src/server/db/*.test.ts"],
    { eager: true },
  );
  const exported = Object.entries(modules).flatMap(([path, mod]) => {
    const name = path.split("/").pop()!.replace(/\.ts$/, "");
    return Object.entries(mod)
      .filter(([, v]) => typeof v === "function" && !/^[A-Z]/.test(v.name ?? ""))
      .map(([fn]) => `${name}.${fn}`);
  });

  it("no unclassified export (add new data functions to REGISTRY)", () => {
    expect(exported.filter((fn) => !(fn in REGISTRY))).toEqual([]);
  });

  it("no stale registry entry", () => {
    expect(Object.keys(REGISTRY).filter((fn) => !exported.includes(fn))).toEqual([]);
  });
});
