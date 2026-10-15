import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

// Optimistic check only: no session cookie → send to /login before rendering. This is not the
// security boundary. Every page, server action and data-layer call re-checks the real session,
// the active school (requireActiveSchool) and the role (can).
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(login);
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/learner/:path*",
    "/parent/:path*",
    "/teacher/:path*",
    "/hod/:path*",
    "/principal/:path*",
    "/system/:path*",
    "/select-school",
  ],
};
