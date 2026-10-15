import { z } from "zod";

import { ROLES } from "./roles";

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
  email: z.string().trim().toLowerCase().email(),
  role: z.enum(INVITABLE_ROLES as [string, ...string[]]),
});

export const roleChangeInput = z.object({ membershipId: id, role: z.enum(ROLES) });

export const schoolSettingsInput = z.object({
  name: name.optional(),
  type: z.enum(["PUBLIC", "PRIVATE"]).optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
});
