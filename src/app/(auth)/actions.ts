"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import type { FormState } from "@/components/form-parts";
import {
  AuthFlowError,
  acceptInviteAsNewUser,
  completeSignIn,
  acceptInviteAsSignedInUser,
  requestPasswordReset,
  resetPassword,
  selectSchool,
  signIn,
  signOut,
} from "@/server/auth/flows";
import { getSessionContext } from "@/server/auth/session";

const MESSAGES: Record<string, string> = {
  INVALID_CREDENTIALS: "That sign-in didn't work. Check your email or username and password.",
  RESET_FAILED: "This reset link is invalid or has expired. Ask for a new one.",
  INVITATION_NOT_FOUND: "This invitation link is not valid.",
  INVITATION_ACCEPTED: "This invitation has already been used.",
  INVITATION_EXPIRED: "This invitation has expired. Ask your school for a new one.",
  INVITATION_CANCELED: "This invitation was cancelled.",
  INVITATION_REJECTED: "This invitation was declined.",
  ACCOUNT_EXISTS_SIGN_IN_FIRST:
    "You already have an account. Sign in first, then open this link again.",
  INVITATION_FOR_ANOTHER_EMAIL: "This invitation was sent to a different email address.",
  SCHOOL_SUSPENDED:
    "Your school's account is suspended, so you can't sign in right now. Contact your school for help.",
};

function failure(error: unknown): FormState {
  if (error instanceof AuthFlowError)
    return { error: MESSAGES[error.code] ?? "Something went wrong." };
  if (error instanceof Error && error.message.startsWith("INVITATION_UNUSABLE")) {
    return { error: "This invitation can no longer be used." };
  }
  if (error instanceof Error && error.message.startsWith("FORBIDDEN: support mode")) {
    return { error: "You're in support mode, which is read-only. Exit support mode first." };
  }
  throw error;
}

// Only same-site relative paths, so `next` can't redirect off-site.
function safeNext(value: FormDataEntryValue | null): string | null {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//")
    ? value
    : null;
}

const loginSchema = z.object({ identifier: z.string().trim().min(1), password: z.string().min(1) });

export async function loginAction(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Enter your email or username and your password." };
  let to: string;
  try {
    const { headers: signedIn, userId } = await signIn(
      parsed.data.identifier,
      parsed.data.password,
      await headers(),
    );
    ({ to } = await completeSignIn(userId, signedIn));
  } catch (error) {
    return failure(error);
  }
  // System admins land on /system; everyone else chooses a school, then "/" routes by role.
  redirect(safeNext(formData.get("next")) ?? to);
}

export async function logoutAction(): Promise<void> {
  const h = await headers();
  await signOut(h, await getSessionContext(h));
  redirect("/login");
}

export async function forgotPasswordAction(_: FormState, formData: FormData): Promise<FormState> {
  const email = z.string().trim().pipe(z.email()).safeParse(formData.get("email"));
  if (!email.success) return { error: "Enter a valid email address." };
  await requestPasswordReset(email.data, await headers());
  return {
    message: "If an account uses that email, a reset link is on its way. It expires in 1 hour.",
  };
}

const resetSchema = z
  .object({ token: z.string().min(1), password: z.string().min(10), confirm: z.string() })
  .refine((v) => v.password === v.confirm, { message: "mismatch" });

export async function resetPasswordAction(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = resetSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: "Passwords must match and be at least 10 characters." };
  }
  try {
    await resetPassword(parsed.data.token, parsed.data.password);
  } catch (error) {
    return failure(error);
  }
  redirect("/login?reset=1");
}

const acceptSchema = z
  .object({
    token: z.string().min(1),
    name: z.string().trim().min(2),
    password: z.string().min(10),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "mismatch" });

export async function acceptInviteAction(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = acceptSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { error: "Enter your name, and a password of at least 10 characters typed twice." };
  }
  try {
    await acceptInviteAsNewUser(parsed.data, await headers());
  } catch (error) {
    return failure(error);
  }
  redirect("/");
}

export async function acceptInviteSignedInAction(
  _: FormState,
  formData: FormData,
): Promise<FormState> {
  const token = z.string().min(1).safeParse(formData.get("token"));
  if (!token.success) return { error: MESSAGES.INVITATION_NOT_FOUND };
  const h = await headers();
  const session = await getSessionContext(h);
  if (!session) redirect(`/login?next=/accept-invite/${encodeURIComponent(token.data)}`);
  try {
    await acceptInviteAsSignedInUser(token.data, session, h);
  } catch (error) {
    return failure(error);
  }
  redirect("/");
}

export async function selectSchoolAction(_: FormState, formData: FormData): Promise<FormState> {
  const schoolId = z.string().min(1).safeParse(formData.get("schoolId"));
  if (!schoolId.success) return { error: "Choose a school." };
  const h = await headers();
  const session = await getSessionContext(h);
  if (!session) redirect("/login");
  try {
    await selectSchool(session, schoolId.data, h);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("FORBIDDEN: support mode")) {
      return { error: "You're in support mode, which is read-only. Exit support mode first." };
    }
    if (error instanceof Error && error.message.startsWith("FORBIDDEN")) {
      return { error: "You are not a member of that school." };
    }
    throw error;
  }
  redirect("/");
}
