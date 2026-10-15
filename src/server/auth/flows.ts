import "server-only";

import { APIError } from "better-auth/api";

import { acceptInvitation, getInvitationForAcceptance } from "@/server/db/invitation";
import { countMySchoolAccess } from "@/server/db/membership";
import { recordPlatformSignIn, recordPlatformSignOut } from "@/server/db/platformAudit";
import { assertCanEnterSchool, recordSchoolSwitch } from "@/server/db/school";
import { exitSupport } from "@/server/db/supportAccess";
import { assertNotInSupport } from "@/server/db/tenant";
import { findUserIdByEmail, isSystemAdmin } from "@/server/db/user";

import { auth } from "./index";
import { getSessionContext } from "./session";
import type { SessionContext } from "./types";
import { withUserCreationAllowed } from "./userCreation";

// Auth use-cases shared by the (auth) server actions and the tests. Each takes the request headers
// explicitly. In a server action, Better Auth's nextCookies plugin writes the cookies; the returned
// `headers` (Set-Cookie) are what tests use to act as the signed-in user.

export class AuthFlowError extends Error {
  constructor(public readonly code: string) {
    super(code);
  }
}

// Turn Set-Cookie response headers into a Cookie request header for a follow-up call.
export function cookieHeaderFrom(responseHeaders: Headers): Headers {
  const cookie = responseHeaders
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return new Headers({ cookie });
}

export async function signIn(identifier: string, password: string, h: Headers) {
  const id = identifier.trim();
  try {
    const { headers, response } = id.includes("@")
      ? await auth.api.signInEmail({
          body: { email: id.toLowerCase(), password },
          headers: h,
          returnHeaders: true,
        })
      : await auth.api.signInUsername({
          body: { username: id, password },
          headers: h,
          returnHeaders: true,
        });
    return { headers, userId: response.user.id };
  } catch (error) {
    if (error instanceof APIError) throw new AuthFlowError("INVALID_CREDENTIALS");
    throw error;
  }
}

// After a successful sign-in: where to go (brief 2b), and the platform sign-in row for system
// admins (G-27). A user whose only schools are suspended or archived is signed straight back out.
export async function completeSignIn(
  userId: string,
  signInHeaders: Headers,
): Promise<{ to: "/system" | "/select-school" }> {
  const h = cookieHeaderFrom(signInHeaders);
  if (await isSystemAdmin(userId)) {
    const session = await getSessionContext(h);
    if (session) await recordPlatformSignIn(session);
    return { to: "/system" };
  }
  const access = await countMySchoolAccess(userId);
  if (access.open === 0 && access.closed > 0) {
    await auth.api.signOut({ headers: h });
    throw new AuthFlowError("SCHOOL_SUSPENDED");
  }
  return { to: "/select-school" };
}

// Signing out ends any open support session ("manual") and, for a system admin, writes the
// platform sign-out row (G-27). Pass the session when the caller has it.
export async function signOut(h: Headers, session?: SessionContext | null) {
  if (session?.user.isSystemAdmin) {
    await exitSupport(session);
    await recordPlatformSignOut(session);
  }
  await auth.api.signOut({ headers: h });
}

export async function selectSchool(session: SessionContext, schoolId: string, h: Headers) {
  assertNotInSupport(session);
  await assertCanEnterSchool(session.user.id, schoolId);
  const { headers } = await auth.api.setActiveOrganization({
    body: { organizationId: schoolId },
    headers: h,
    returnHeaders: true,
  });
  await recordSchoolSwitch({
    userId: session.user.id,
    fromSchoolId: session.activeSchoolId,
    toSchoolId: schoolId,
  });
  return { headers };
}

// Always resolves the same way whether or not the email exists (no account enumeration).
export async function requestPasswordReset(email: string, h?: Headers) {
  try {
    await auth.api.requestPasswordReset({
      body: { email: email.trim().toLowerCase(), redirectTo: "/reset-password" },
      headers: h,
    });
  } catch (error) {
    if (!(error instanceof APIError)) throw error;
  }
}

export async function resetPassword(token: string, newPassword: string) {
  try {
    await auth.api.resetPassword({ body: { token, newPassword } });
  } catch (error) {
    if (error instanceof APIError) throw new AuthFlowError("RESET_FAILED");
    throw error;
  }
}

// Invitee has no account yet: create it (the only HTTP-unreachable sign-up path), claim the
// invitation, and enter the school.
export async function acceptInviteAsNewUser(
  input: { token: string; name: string; password: string },
  h: Headers,
) {
  const inv = await getInvitationForAcceptance(input.token);
  if (!inv) throw new AuthFlowError("INVITATION_NOT_FOUND");
  if (!inv.usable)
    throw new AuthFlowError(`INVITATION_${(inv.reason ?? "unusable").toUpperCase()}`);
  if (await findUserIdByEmail(inv.email)) throw new AuthFlowError("ACCOUNT_EXISTS_SIGN_IN_FIRST");

  const { headers: signUpHeaders, response } = await withUserCreationAllowed("invitation", () =>
    auth.api.signUpEmail({
      body: { email: inv.email, password: input.password, name: input.name.trim() },
      headers: h,
      returnHeaders: true,
    }),
  );

  await acceptInvitation({ invitationId: inv.id, userId: response.user.id, userEmail: inv.email });
  // A system-admin invitation grants the platform flag only; there is no school to enter.
  if (!inv.schoolId) return { headers: signUpHeaders, userId: response.user.id, schoolId: null };

  const sessionHeaders = cookieHeaderFrom(signUpHeaders);
  await auth.api.setActiveOrganization({
    body: { organizationId: inv.schoolId },
    headers: sessionHeaders,
  });
  await recordSchoolSwitch({
    userId: response.user.id,
    fromSchoolId: null,
    toSchoolId: inv.schoolId,
  });
  return { headers: signUpHeaders, userId: response.user.id, schoolId: inv.schoolId };
}

// Invitee already has an account (e.g. a parent invited by a second school) and is signed in.
export async function acceptInviteAsSignedInUser(
  token: string,
  session: SessionContext,
  h: Headers,
) {
  const inv = await getInvitationForAcceptance(token);
  if (!inv) throw new AuthFlowError("INVITATION_NOT_FOUND");
  if (!inv.usable)
    throw new AuthFlowError(`INVITATION_${(inv.reason ?? "unusable").toUpperCase()}`);
  if (inv.email.toLowerCase() !== session.user.email.toLowerCase()) {
    throw new AuthFlowError("INVITATION_FOR_ANOTHER_EMAIL");
  }
  assertNotInSupport(session);
  await acceptInvitation({
    invitationId: inv.id,
    userId: session.user.id,
    userEmail: session.user.email,
  });
  if (!inv.schoolId) return { schoolId: null };
  await auth.api.setActiveOrganization({ body: { organizationId: inv.schoolId }, headers: h });
  await recordSchoolSwitch({
    userId: session.user.id,
    fromSchoolId: session.activeSchoolId,
    toSchoolId: inv.schoolId,
  });
  return { schoolId: inv.schoolId };
}
