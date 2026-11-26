import Link from "next/link";
import { Suspense } from "react";

import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { formatDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { requireRole } from "@/server/auth/guards";
import { listMyAppointments } from "@/server/db/appointment";
import { listMyConsentRequests } from "@/server/db/consent";
import { listMyConversations } from "@/server/db/message";
import { listMyNotices } from "@/server/db/notice";
import { type ChildOverview, getMyChildrenOverview } from "@/server/db/parentView";
import { getActiveSchool } from "@/server/db/school";

export const metadata = { title: "Parent · School Performance Hub" };

function Tile({ href, title, line }: { href: string; title: string; line: string }) {
  return (
    <Link href={href} className="flex flex-col gap-1 rounded-lg border p-4 hover:bg-muted/50">
      <span className="font-medium">{title}</span>
      <span className="text-sm text-muted-foreground">{line}</span>
    </Link>
  );
}

// One linked child: this term's attendance and any support the school has started for them, with
// its status and, once closed, the outcome. Staff notes, reasons and other learners never appear
// (src/server/db/parentView.ts).
function ChildCard({ child }: { child: ChildOverview }) {
  const a = child.attendance;
  return (
    <li className="flex flex-col gap-3 rounded-lg border p-4">
      <h3 className="font-medium">
        {child.name} <span className="text-muted-foreground">· {child.className}</span>
      </h3>
      <p className="text-sm">
        <span className="font-medium">Attendance{child.term ? ` (${child.term})` : ""}:</span>{" "}
        {a.days === 0
          ? "no register taken yet this term."
          : `present ${a.present + a.late} of ${a.days} school days recorded` +
            `${a.late ? ` (late on ${a.late})` : ""} · absent ${a.absent}.`}
      </p>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">Support from the school</span>
        {child.referrals.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing at the moment.</p>
        ) : (
          <ul aria-label={`Support for ${child.name}`} className="flex flex-col gap-2">
            {child.referrals.map((r) => (
              <li key={r.id} className="flex flex-col gap-1 rounded-md bg-muted p-3 text-sm">
                <span className="flex items-start justify-between gap-3">
                  <span>Started {formatDate(r.openedOn)}</span>
                  <span
                    className={cn(
                      "shrink-0 rounded px-1.5 py-0.5 text-xs font-medium",
                      r.status === "open"
                        ? "bg-warning-soft text-warning-strong"
                        : "bg-success-soft text-success-strong",
                    )}
                  >
                    {r.status === "open" ? "In progress" : "Completed"}
                  </span>
                </span>
                {r.status === "open" ? (
                  <span className="text-muted-foreground">
                    A member of staff is following up. You may be contacted.
                  </span>
                ) : (
                  <>
                    <span className="text-xs text-muted-foreground">
                      Completed {formatDate(r.closedOn!)}
                    </span>
                    <span>
                      <span className="font-medium">Outcome:</span> {r.outcome}
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}

// A parent's home: their linked children (and only those), and what is waiting for them.
async function Home() {
  const session = await requireRole(["parent"], "/parent");
  const [school, children, notices, forms, meetings, conversations] = await Promise.all([
    getActiveSchool(session),
    getMyChildrenOverview(session),
    listMyNotices(session),
    listMyConsentRequests(session),
    listMyAppointments(session),
    listMyConversations(session),
  ]);
  const toAck = notices.filter((n) => n.requiresAck && !n.acknowledgedAt).length;
  const toAnswer = forms.filter((f) => f.open && f.children.some((c) => !c.current)).length;
  const upcoming = meetings.filter((m) => m.status === "requested" || m.status === "confirmed");
  const replies = conversations.filter((c) => c.awaitingYou && c.status === "open").length;
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Parent home</h1>
        <p className="text-sm text-muted-foreground">
          Signed in as {session.user.name} at {school.name}.
        </p>
      </div>
      <section className="flex flex-col gap-2" aria-labelledby="ph-children">
        <h2 id="ph-children" className="font-medium">
          Your children
        </h2>
        {children.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No children are linked to your account yet. Ask the school office to link them.
          </p>
        ) : (
          <ul aria-label="Your children" className="flex flex-col gap-3">
            {children.map((c) => (
              <ChildCard key={c.id} child={c} />
            ))}
          </ul>
        )}
      </section>
      <div className="grid gap-3 sm:grid-cols-2">
        <Tile
          href="/parent/notices"
          title="Notices"
          line={
            toAck
              ? `${toAck} to acknowledge`
              : `${notices.length} ${notices.length === 1 ? "notice" : "notices"}`
          }
        />
        <Tile
          href="/parent/consent"
          title="Consent forms"
          line={toAnswer ? `${toAnswer} waiting for your answer` : "Nothing waiting"}
        />
        <Tile
          href="/parent/appointments"
          title="Meetings with teachers"
          line={
            upcoming.length ? `${upcoming.length} upcoming` : "Book a time a teacher has offered"
          }
        />
        <Tile
          href="/parent/messages"
          title="Messages"
          line={
            replies ? `${replies} new ${replies === 1 ? "reply" : "replies"}` : "Write to a teacher"
          }
        />
      </div>
    </>
  );
}

export default function ParentHomePage() {
  return (
    <RoleShell title="Parent" nav={navFor("parent")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Home />
      </Suspense>
    </RoleShell>
  );
}
