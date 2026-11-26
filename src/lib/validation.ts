import { z } from "zod";

import { ROLES, SYSTEM_GRANTABLE_ROLES } from "./roles";
import { SUPPORT_DEFAULT_MINUTES, SUPPORT_MAX_MINUTES, SUPPORT_MIN_REASON } from "./support";

// Input schemas shared by forms (browser) and the data layer (server).

const name = z.string().trim().min(1, "Required").max(100);
const id = z.string().trim().min(1);
const optionalId = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional();

export const gradeInput = z.object({ name, sortOrder: z.coerce.number().int().min(0).max(100) });

export const departmentInput = z.object({ name, hodMembershipId: optionalId });

export const subjectInput = z.object({
  name,
  code: z
    .string()
    .trim()
    .max(20)
    .optional()
    .transform((v) => (v ? v : null)),
  departmentId: id,
});

export const classInput = z.object({
  name: z.string().trim().min(1).max(20),
  gradeId: id,
  academicYear: z.coerce.number().int().min(2020).max(2100),
  registerTeacherMembershipId: optionalId,
});

export const termInput = z
  .object({
    academicYear: z.coerce.number().int().min(2020).max(2100),
    number: z.coerce.number().int().min(1).max(4),
    name,
    startDate: z.coerce.date(),
    endDate: z.coerce.date(),
  })
  .refine((t) => t.startDate < t.endDate, {
    message: "End date must be after start date",
    path: ["endDate"],
  });

export const classSubjectInput = z.object({
  classId: id,
  subjectId: id,
  teacherMembershipId: optionalId,
});

// Learners sign in with school-issued usernames (G-03) and are not invited by email.
export const INVITABLE_ROLES = ROLES.filter((r) => r !== "learner");

export const invitationInput = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  role: z.enum(INVITABLE_ROLES as [string, ...string[]]),
});

export const roleChangeInput = z.object({ membershipId: id, role: z.enum(ROLES) });

// ─── Timetable ─────────────────────────────────────────────

export const WEEKDAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export const WEEKDAY_LABELS: Record<Weekday, string> = {
  MONDAY: "Monday",
  TUESDAY: "Tuesday",
  WEDNESDAY: "Wednesday",
  THURSDAY: "Thursday",
  FRIDAY: "Friday",
};

const clock = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour time, e.g. 07:45");

export const periodInput = z
  .object({
    name: z.string().trim().min(1).max(40),
    sortOrder: z.coerce.number().int().min(0).max(50),
    startTime: clock,
    endTime: clock,
    isTeaching: z
      .union([z.boolean(), z.literal("on"), z.literal("true"), z.literal("false"), z.literal("")])
      .optional()
      .transform((v) => v === undefined || v === true || v === "on" || v === "true"),
  })
  .refine((p) => p.startTime < p.endTime, {
    message: "End time must be after start time",
    path: ["endTime"],
  });

export const slotInput = z.object({
  termId: id,
  classId: id,
  subjectId: id,
  teacherMembershipId: id,
  periodId: id,
  day: z.enum(WEEKDAYS),
});

// ─── Learners ──────────────────────────────────────────────

export const learnerInput = z.object({
  firstName: name,
  lastName: name,
  admissionNumber: z.string().trim().min(1).max(30),
  classId: id,
  membershipId: optionalId,
});

export const guardianLinkInput = z.object({
  learnerId: id,
  parentMembershipId: id,
  relationship: z
    .string()
    .trim()
    .max(30)
    .optional()
    .transform((v) => (v ? v : null)),
});

export const schoolSettingsInput = z.object({
  name: name.optional(),
  type: z.enum(["PUBLIC", "PRIVATE"]).optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
});

// ─── Platform (system admin) ───────────────────────────────

const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address"));
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

// G-24: a system admin grants staff roles only. Parent and learner are rejected here.
export const staffInvitationInput = z.object({
  email,
  role: z.enum(SYSTEM_GRANTABLE_ROLES, {
    error: "A system administrator can invite School Admin, Principal, HOD or Teacher only.",
  }),
});

export const systemAdminInvitationInput = z.object({ email });

export const schoolCreateInput = z.object({
  name: z.string().trim().min(3, "School name must be at least 3 characters").max(120),
  type: z.enum(["PUBLIC", "PRIVATE"]),
  firstAdminEmail: email.optional().or(z.literal("").transform(() => undefined)),
});

export const supportEntryInput = z.object({
  schoolId: z.string().trim().min(1, "Choose the school you need to support"),
  reason: z
    .string()
    .trim()
    .min(SUPPORT_MIN_REASON, `Give a reason of at least ${SUPPORT_MIN_REASON} characters`)
    .max(500),
  durationMinutes: z.coerce
    .number()
    .int()
    .min(1)
    .max(SUPPORT_MAX_MINUTES, `Support sessions last at most ${SUPPORT_MAX_MINUTES} minutes`)
    .default(SUPPORT_DEFAULT_MINUTES),
  confirmed: z.literal(true, { error: "Confirm that you understand reads are audited" }),
});

export const INTEGRATION_STATUSES = ["proposed", "approved", "unavailable", "pending"] as const;

export const integrationInput = z.object({
  name: z.string().trim().min(2).max(80),
  category: z.string().trim().min(2).max(80),
  status: z.enum(INTEGRATION_STATUSES),
  approvalReference: optionalText(120),
  ownerContact: optionalText(200),
  notes: optionalText(1000),
});

// ─── Curriculum ────────────────────────────────────────────

// G-20 (provisional, pending MSP). Values match the Postgres LessonReason enum.
export const LESSON_REASONS = [
  "absent",
  "school_event",
  "exam",
  "load_shedding",
  "resource_shortage",
  "other",
] as const;
export type LessonReason = (typeof LESSON_REASONS)[number];
export const LESSON_REASON_LABELS: Record<LessonReason, string> = {
  absent: "I was absent",
  school_event: "School event",
  exam: "Exams",
  load_shedding: "Load shedding",
  resource_shortage: "No resources",
  other: "Other",
};

export const curriculumTopicInput = z.object({
  termId: id,
  subjectId: id,
  gradeId: id,
  week: z.coerce.number().int().min(1, "Week starts at 1").max(20),
  title: z.string().trim().min(2, "Give the topic a title").max(120),
  description: optionalText(500),
});

const isoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date");

// Marking one of today's lessons. The date is never input: the server uses today in the school's
// timezone. "Recovery after today" is checked there too, because "today" depends on that timezone.
export const lessonRecordInput = z.discriminatedUnion("status", [
  z.object({ slotId: id, status: z.literal("done"), topicId: optionalId }),
  z
    .object({
      slotId: id,
      status: z.literal("not_done"),
      reason: z.enum(LESSON_REASONS, { error: "Pick a reason" }),
      reasonNote: optionalText(300),
      recoveryDate: isoDate,
    })
    .refine((r) => r.reason !== "other" || !!r.reasonNote, {
      message: "Say briefly what happened",
      path: ["reasonNote"],
    }),
]);

// ─── Educator status and relief ────────────────────────────

// Today only: the server sets the date from the school's timezone.
export const STAFF_STATUSES = ["present", "approved_leave", "duty"] as const;
export const staffStatusInput = z.object({
  membershipId: z.string().trim().min(1, "Choose a staff member"),
  status: z.enum(STAFF_STATUSES, { error: "Choose a status" }),
  note: optionalText(200),
});

export const reliefAssignInput = z.object({
  slotId: id,
  reliefMembershipId: z.string().trim().min(1, "Choose a teacher"),
});

// ─── Missed-lesson reports and verification ────────────────

// The learner names the lesson only (neutral, no free text); the server sets the date to today.
export const missedLessonReportInput = z.object({ slotId: id });

export const caseResponseInput = z.object({
  caseId: id,
  body: z.string().trim().min(2, "Write your response").max(1000),
});

// upheld: the lesson did not take place. The recovery date is needed only when the decision turns
// the lesson record into "not done" (checked in the data layer, which knows the record).
export const CASE_DECISIONS = ["upheld", "dismissed"] as const;
export const caseDecisionInput = z.object({
  caseId: id,
  decision: z.enum(CASE_DECISIONS, { error: "Choose a decision" }),
  note: z.string().trim().min(2, "Give a short reason for the decision").max(1000),
  recoveryDate: isoDate.optional().or(z.literal("").transform(() => undefined)),
});

// ─── Learner early warning and intervention ────────────────

// Today's register for one class: the server sets the date from the school's timezone.
export const ATTENDANCE_STATUSES = ["present", "absent", "late"] as const;
export const ATTENDANCE_LABELS: Record<(typeof ATTENDANCE_STATUSES)[number], string> = {
  present: "Present",
  absent: "Absent",
  late: "Late",
};
export const attendanceInput = z.object({
  classId: id,
  entries: z
    .array(z.object({ learnerId: id, status: z.enum(ATTENDANCE_STATUSES) }))
    .min(1, "The class has no learners")
    .max(200),
});

export const missedWorkInput = z.object({
  learnerId: id,
  classSubjectId: z.string().trim().min(1, "Choose the subject"),
  title: z.string().trim().min(2, "Say what the work was").max(120),
  dueDate: isoDate,
});

// Where a referral was started from (week 10). Always submitted by a person; the server re-checks
// the source (src/server/db/referral.ts) and never trusts the label from the form.
export const REFERRAL_SOURCES = ["manual", "risk", "verification", "pacing"] as const;
export const referralInput = z.object({
  learnerId: z.string().trim().min(1, "Choose the learner"),
  reason: z.string().trim().min(5, "Say briefly why you are referring this learner").max(1000),
  ownerMembershipId: z.string().trim().min(1, "Choose who owns the referral"),
  dueDate: isoDate,
  source: z.enum(REFERRAL_SOURCES).default("manual"),
  sourceRef: optionalId,
});

export const REFERRAL_ENTRY_KINDS = ["action", "evidence", "parent_contact"] as const;
export const REFERRAL_ENTRY_LABELS: Record<(typeof REFERRAL_ENTRY_KINDS)[number], string> = {
  action: "Action taken",
  evidence: "Evidence note",
  parent_contact: "Parent contact",
};
export const referralEntryInput = z.object({
  referralId: id,
  kind: z.enum(REFERRAL_ENTRY_KINDS, { error: "Choose what this is" }),
  body: z.string().trim().min(2, "Write the note first").max(1000),
});

export const referralCloseInput = z.object({
  referralId: id,
  outcome: z.string().trim().min(5, "Describe the outcome").max(1000),
});

// A note on one class-subject's pacing. Who may write which kind is can()'s job (pacing.approve
// for comment / acknowledgement, pacing.respond for response); the term and week come from today.
export const PACING_NOTE_KINDS = ["comment", "acknowledgement", "response"] as const;
export const pacingNoteInput = z
  .object({
    classSubjectId: id,
    kind: z.enum(PACING_NOTE_KINDS),
    body: optionalText(1000),
  })
  .refine((n) => n.kind === "acknowledgement" || !!n.body, {
    message: "Write a note first",
    path: ["body"],
  });

// ─── Parent portal (week 9) ────────────────────────────────

export const NOTICE_AUDIENCES = ["school", "staff", "parents", "learners"] as const;
export const NOTICE_AUDIENCE_LABELS: Record<(typeof NOTICE_AUDIENCES)[number], string> = {
  school: "Everyone",
  staff: "Staff",
  parents: "Parents",
  learners: "Learners",
};
// Published straight away. A grade narrows parents and learners only, so not a staff notice.
export const noticeInput = z
  .object({
    title: z.string().trim().min(3, "Give the notice a title").max(120),
    body: z.string().trim().min(5, "Write the notice").max(4000),
    audience: z.enum(NOTICE_AUDIENCES, { error: "Choose who it is for" }),
    gradeId: optionalId,
    requiresAck: z.boolean().default(false),
  })
  .refine((n) => !(n.audience === "staff" && n.gradeId), {
    message: "A grade applies to parents and learners, not staff notices",
    path: ["gradeId"],
  });

export const consentRequestInput = z.object({
  title: z.string().trim().min(3, "Give the form a title").max(120),
  body: z.string().trim().min(5, "Say what parents are consenting to").max(4000),
  gradeId: optionalId,
  dueDate: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .pipe(isoDate.nullable().optional()),
});

export const CONSENT_DECISIONS = ["granted", "denied", "withdrawn"] as const;
export const CONSENT_DECISION_LABELS: Record<(typeof CONSENT_DECISIONS)[number], string> = {
  granted: "Consent given",
  denied: "Consent refused",
  withdrawn: "Consent withdrawn",
};
export const consentInput = z.object({
  requestId: id,
  learnerId: id,
  decision: z.enum(CONSENT_DECISIONS, { error: "Choose yes or no" }),
  note: optionalText(500),
});

// A time a staff member offers for parent meetings, today or later (checked in the data layer,
// which knows the school's date and time).
export const consultationSlotInput = z
  .object({
    date: isoDate,
    startTime: clock,
    endTime: clock,
    location: optionalText(60),
  })
  .refine((s) => s.startTime < s.endTime, {
    message: "The slot must end after it starts",
    path: ["endTime"],
  });

export const APPOINTMENT_REASONS = [
  "academic",
  "attendance",
  "behaviour",
  "wellbeing",
  "other",
] as const;
export const APPOINTMENT_REASON_LABELS: Record<(typeof APPOINTMENT_REASONS)[number], string> = {
  academic: "Schoolwork and progress",
  attendance: "Attendance",
  behaviour: "Behaviour",
  wellbeing: "Wellbeing",
  other: "Something else",
};
export const APPOINTMENT_STATUS_LABELS = {
  requested: "Waiting for the teacher",
  confirmed: "Confirmed",
  declined: "Declined",
  cancelled: "Cancelled",
} as const;

export const appointmentInput = z.object({
  slotId: id,
  learnerId: id,
  reason: z.enum(APPOINTMENT_REASONS, { error: "Choose what the meeting is about" }),
  note: optionalText(300),
});

export const appointmentDecisionInput = z.object({
  appointmentId: id,
  decision: z.enum(["confirmed", "declined"]),
});

export const rescheduleInput = z.object({ appointmentId: id, slotId: id });

// After a confirmed meeting (week 10): did it take place, and a short staff-only note.
export const MEETING_ATTENDANCE = ["attended", "no_show"] as const;
export const MEETING_ATTENDANCE_LABELS: Record<(typeof MEETING_ATTENDANCE)[number], string> = {
  attended: "Took place",
  no_show: "Parent did not come",
};
export const meetingOutcomeInput = z.object({
  appointmentId: id,
  attendance: z.enum(MEETING_ATTENDANCE, { error: "Say whether the meeting took place" }),
  note: optionalText(500),
});

// Bounded messaging: plain text, at most MESSAGE_MAX_LENGTH characters, no attachments.
export const MESSAGE_MAX_LENGTH = 1000;
const messageBody = z
  .string()
  .trim()
  .min(1, "Write your message first")
  .max(MESSAGE_MAX_LENGTH, `Keep it to ${MESSAGE_MAX_LENGTH} characters`);

// A parent starts (or continues) a conversation with one of their child's teachers.
export const newMessageInput = z.object({
  learnerId: id,
  staffMembershipId: id,
  body: messageBody,
});

export const replyInput = z.object({ conversationId: id, body: messageBody });
