import { describe, expect, it } from "vitest";

import { prisma } from "@/server/db/client";
import { auth } from "@/server/auth";
import { bootstrapSchool } from "@/server/auth/bootstrap";
import {
  AuthFlowError,
  acceptInviteAsNewUser,
  cookieHeaderFrom,
  requestPasswordReset,
  resetPassword,
  selectSchool,
  signOut,
} from "@/server/auth/flows";
import { getSessionContext } from "@/server/auth/session";
import { listAuditLog } from "@/server/db/auditLog";
import { sendEmail } from "@/server/email";

import {
  PASSWORD,
  fictionalEmail,
  schoolWithAdmin,
  sessionFor,
  signInAs,
  uid,
} from "../helpers/fixtures";
import { firstUrl, waitForEmail } from "../helpers/mailpit";

describe("login, school selection, logout", () => {
  it("login creates a session with activeSchoolId = null and no role", async () => {
    const email = fictionalEmail("admin");
    await bootstrapSchool({
      school: { name: "Login School", slug: uid("login-"), type: "PUBLIC" },
      admin: { name: "Admin", email, password: PASSWORD },
    });

    const session = await sessionFor(await signInAs(email));

    expect(session.user.email).toBe(email);
    expect(session.activeSchoolId).toBeNull();
    expect(session.role).toBeNull();
  });

  it("selecting a school sets activeSchoolId, resolves the role, and scoped queries work", async () => {
    const email = fictionalEmail("admin");
    const { school } = await bootstrapSchool({
      school: { name: "Select School", slug: uid("select-"), type: "PUBLIC" },
      admin: { name: "Admin", email, password: PASSWORD },
    });
    const headers = await signInAs(email);

    await selectSchool(await sessionFor(headers), school.id, headers);
    const session = await sessionFor(headers);

    expect(session.activeSchoolId).toBe(school.id);
    expect(session.role).toBe("admin");
    const log = await listAuditLog(session);
    expect(log.map((r) => r.action)).toEqual(
      expect.arrayContaining(["school.create", "membership.create", "session.school_switch"]),
    );
    expect(log.every((r) => r.schoolId === school.id)).toBe(true);
  });

  it("cannot select a school the user is not a member of", async () => {
    const a = await schoolWithAdmin("A");
    const b = await schoolWithAdmin("B");
    await expect(selectSchool(a.session, b.school.id, a.headers)).rejects.toThrow(/FORBIDDEN/);
    expect((await sessionFor(a.headers)).activeSchoolId).toBe(a.school.id);
  });

  it("logout clears the session", async () => {
    const { headers } = await schoolWithAdmin();
    await signOut(headers);
    expect(await getSessionContext(headers)).toBeNull();
  });

  it("rejects a wrong password without saying which part was wrong", async () => {
    const { adminEmail } = await schoolWithAdmin();
    await expect(signInAs(adminEmail, "wrong-password-123")).rejects.toThrow("INVALID_CREDENTIALS");
  });
});

describe("password reset", () => {
  it("sends the reset email to Mailpit and the link sets a new password", async () => {
    const { adminEmail } = await schoolWithAdmin();

    await requestPasswordReset(adminEmail);
    const email = await waitForEmail(adminEmail);
    expect(email.subject).toMatch(/reset/i);

    // Link: <baseURL>/api/auth/reset-password/<token>?callbackURL=/reset-password
    const token = new URL(firstUrl(email.text)).pathname.split("/").pop()!;
    await resetPassword(token, "Brand-New-Pass-456");

    await expect(signInAs(adminEmail, PASSWORD)).rejects.toThrow("INVALID_CREDENTIALS");
    expect((await sessionFor(await signInAs(adminEmail, "Brand-New-Pass-456"))).user.email).toBe(
      adminEmail,
    );
  });

  it("does not reveal whether an email exists", async () => {
    await expect(requestPasswordReset(fictionalEmail("nobody"))).resolves.toBeUndefined();
  });

  it("never sends to a synthetic learner address (G-09)", async () => {
    const result = await sendEmail({
      to: "learner1@learners.some-school.internal",
      subject: "x",
      text: "x",
    });
    expect(result).toEqual({ sent: false, reason: expect.stringContaining("G-09") });
  });
});

describe("no public sign-up", () => {
  it("still allows sign-in over HTTP (the allowlist is not blocking everything)", async () => {
    const { adminEmail } = await schoolWithAdmin();
    const res = await auth.handler(
      new Request("http://localhost:3000/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({ email: adminEmail, password: PASSWORD }),
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.getSetCookie().some((c) => c.includes("session_token"))).toBe(true);
  });

  it("blocks sign-up over HTTP", async () => {
    const res = await auth.handler(
      new Request("http://localhost:3000/api/auth/sign-up/email", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({
          email: fictionalEmail("intruder"),
          password: PASSWORD,
          name: "Intruder",
        }),
      }),
    );
    expect(res.status).toBe(404);
  });

  it("blocks Better Auth organization admin endpoints over HTTP", async () => {
    const { headers } = await schoolWithAdmin();
    const res = await auth.handler(
      new Request("http://localhost:3000/api/auth/organization/invite-member", {
        method: "POST",
        headers: {
          cookie: headers.get("cookie")!,
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ email: fictionalEmail("x"), role: "admin" }),
      }),
    );
    expect(res.status).toBe(404);
  });

  it("refuses to create a user outside invitation acceptance or bootstrap", async () => {
    const email = fictionalEmail("direct");
    await expect(
      auth.api.signUpEmail({ body: { email, password: PASSWORD, name: "Direct" } }),
    ).rejects.toThrow();
    expect(await prisma.user.count({ where: { email } })).toBe(0);
  });
});

describe("accept invite", () => {
  async function pendingInvitation(
    schoolId: string,
    inviterId: string,
    role: "teacher" | "parent" = "teacher",
  ) {
    // Test-only setup; the admin invite screen (phase F) creates these through the data layer.
    return prisma.invitation.create({
      data: {
        schoolId,
        inviterId,
        email: fictionalEmail(role),
        role,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
  }

  it("creates the account and a membership with the invited role, and enters the school", async () => {
    const { school, adminUserId } = await schoolWithAdmin();
    const inv = await pendingInvitation(school.id, adminUserId);

    const { headers } = await acceptInviteAsNewUser(
      { token: inv.id, name: "New Teacher", password: PASSWORD },
      new Headers(),
    );
    const session = await sessionFor(cookieHeaderFrom(headers));

    expect(session.activeSchoolId).toBe(school.id);
    expect(session.role).toBe("teacher");
    expect((await prisma.invitation.findUniqueOrThrow({ where: { id: inv.id } })).status).toBe(
      "accepted",
    );
  });

  it("a token works only once", async () => {
    const { school, adminUserId } = await schoolWithAdmin();
    const inv = await pendingInvitation(school.id, adminUserId);
    await acceptInviteAsNewUser({ token: inv.id, name: "Once", password: PASSWORD }, new Headers());

    await expect(
      acceptInviteAsNewUser({ token: inv.id, name: "Twice", password: PASSWORD }, new Headers()),
    ).rejects.toThrow(AuthFlowError);
  });

  it("an expired invitation cannot be used", async () => {
    const { school, adminUserId } = await schoolWithAdmin();
    const inv = await pendingInvitation(school.id, adminUserId);
    await prisma.invitation.update({
      where: { id: inv.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    await expect(
      acceptInviteAsNewUser({ token: inv.id, name: "Late", password: PASSWORD }, new Headers()),
    ).rejects.toThrow("INVITATION_EXPIRED");
  });
});
