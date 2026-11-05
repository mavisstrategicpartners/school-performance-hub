import Link from "next/link";

import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { ReferralRow } from "@/server/db/referral";

// Overdue in red, open in amber, closed in green; always with words.
export function ReferralStatus({ status, overdue }: { status: string; overdue: boolean }) {
  const [label, tint] = overdue
    ? ["Overdue", "bg-destructive text-destructive-foreground"]
    : status === "open"
      ? ["Open", "bg-warning-soft text-warning-strong"]
      : ["Closed", "bg-success-soft text-success-strong"];
  return (
    <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-xs font-medium", tint)}>{label}</span>
  );
}

export function ReferralList({
  referrals,
  showLearner = true,
}: {
  referrals: ReferralRow[];
  showLearner?: boolean;
}) {
  return (
    <ol aria-label="Referrals" className="flex flex-col divide-y rounded-lg border">
      {referrals.map((r) => (
        <li key={r.id}>
          <Link
            href={`/teacher/referrals/${r.id}`}
            className="flex flex-col gap-1 p-3 hover:bg-muted/50 sm:flex-row sm:items-start sm:justify-between"
          >
            <span className="flex min-w-0 flex-col">
              {showLearner && (
                <span className="font-medium">
                  {r.learnerName} <span className="text-muted-foreground">· {r.className}</span>
                </span>
              )}
              <span className="line-clamp-2 text-sm">{r.reason}</span>
              <span className="text-xs text-muted-foreground">
                {r.mine ? "You own this" : `Owner: ${r.ownerName}`} ·{" "}
                {r.status === "open" ? `due ${formatDate(r.dueDate)}` : "closed"} · {r.entries} log
                entr{r.entries === 1 ? "y" : "ies"}
              </span>
            </span>
            <ReferralStatus status={r.status} overdue={r.overdue} />
          </Link>
        </li>
      ))}
    </ol>
  );
}
