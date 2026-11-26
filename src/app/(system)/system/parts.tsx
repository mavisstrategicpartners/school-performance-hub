import Link from "next/link";

import { clockTime } from "@/lib/support";
import type { SessionContext } from "@/server/auth/types";
import { listMySchools } from "@/server/db/membership";

import { RefreshAt } from "./refresh-at";
import { instantDate } from "@/lib/dates";

export { Empty, Loading, PageTitle, Section } from "@/app/(admin)/admin/section";

// Top of every /system page: the support-mode banner while a session is open, otherwise a link to
// the admin's own school home if they also belong to a school (brief 2b).
export async function SystemFrame({ session }: { session: SessionContext }) {
  const support = session.support;
  if (support) {
    const until = clockTime(support.expiresAt, support.schoolTimezone);
    return (
      <div
        role="status"
        aria-label="Support mode"
        className="flex flex-col gap-1 rounded-lg border border-warning-strong bg-warning-soft p-3 text-sm text-foreground"
      >
        <p className="font-medium">
          Support mode active for {support.schoolName} until {until}. Reads are being audited.
        </p>
        <p>
          Read-only: every change is refused.{" "}
          <Link href="/system/support" className="underline underline-offset-4">
            Exit support mode
          </Link>
        </p>
        <RefreshAt at={support.expiresAt.toISOString()} />
      </div>
    );
  }
  const schools = await listMySchools(session.user.id);
  if (schools.length === 0) return null;
  return (
    <p className="text-sm text-muted-foreground">
      You also belong to {schools.length === 1 ? schools[0].schoolName : "other schools"}.{" "}
      <Link href="/select-school" className="underline underline-offset-4">
        Go to your school home
      </Link>
    </p>
  );
}

const STATUS_STYLES: Record<string, string> = {
  active: "bg-success-soft text-success-strong",
  suspended: "bg-warning-soft text-warning-strong",
  archived: "bg-muted text-muted-foreground",
};

export function SchoolStatusBadge({
  status,
  archivedAt,
}: {
  status: string;
  archivedAt: Date | null;
}) {
  const label = archivedAt ? "archived" : status;
  return (
    <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${STATUS_STYLES[label] ?? ""}`}>
      {label}
    </span>
  );
}

export const day = (d: Date) => instantDate(d);
