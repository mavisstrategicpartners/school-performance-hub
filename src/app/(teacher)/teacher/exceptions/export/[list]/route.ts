import type { NextRequest } from "next/server";

import { getSessionContext } from "@/server/auth/session";
import { EXCEPTION_KINDS, type ExceptionKind, exportExceptionsCsv } from "@/server/db/dashboard";
import { ForbiddenError, NotSignedInError } from "@/server/db/tenant";

// CSV export of one exceptions list (the Principal: whole school; an HOD: their departments). The
// data layer checks dashboard.export and writes the audit row before anything is returned.
export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/teacher/exceptions/export/[list]">,
) {
  const { list } = await params;
  if (!(EXCEPTION_KINDS as readonly string[]).includes(list)) {
    return new Response("Unknown list.", { status: 404 });
  }
  const session = await getSessionContext(request.headers);
  if (!session) return new Response("Sign in first.", { status: 401 });
  try {
    const { filename, csv } = await exportExceptionsCsv(session, list as ExceptionKind);
    return new Response(csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${filename}"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof NotSignedInError) return new Response("Sign in first.", { status: 401 });
    if (error instanceof ForbiddenError) return new Response("Not allowed.", { status: 403 });
    if (error instanceof Error && error.message === "ACTIVE_SCHOOL_REQUIRED") {
      return new Response("Choose a school first.", { status: 409 });
    }
    throw error;
  }
}
