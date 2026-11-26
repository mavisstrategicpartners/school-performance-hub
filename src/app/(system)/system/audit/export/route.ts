import type { NextRequest } from "next/server";

import { getSessionContext } from "@/server/auth/session";
import { exportPlatformAuditCsv } from "@/server/db/platformAudit";
import { ForbiddenError, NotSignedInError } from "@/server/db/tenant";
import { instantDate } from "@/lib/dates";

// CSV export of the platform audit log. System admins only (the data layer checks), never in
// support mode (export is not a read), and the export itself is audited.
export async function GET(request: NextRequest) {
  const session = await getSessionContext(request.headers);
  try {
    const csv = await exportPlatformAuditCsv(session!);
    const stamp = instantDate(new Date());
    return new Response(csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="platform-audit-${stamp}.csv"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof NotSignedInError || !session)
      return new Response("Sign in first.", { status: 401 });
    if (error instanceof ForbiddenError) return new Response("Not allowed.", { status: 403 });
    throw error;
  }
}
