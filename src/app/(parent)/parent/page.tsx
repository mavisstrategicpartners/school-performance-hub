import Link from "next/link";
import { Suspense } from "react";

import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";
import { listMyAppointments } from "@/server/db/appointment";
import { listMyConsentRequests } from "@/server/db/consent";
import { listMyConversations } from "@/server/db/message";
import { listMyChildren } from "@/server/db/guardianLink";
import { listMyNotices } from "@/server/db/notice";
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

// A parent's home: their linked children (and only those), and what is waiting for them.
async function Home() {
  const session = await requireRole(["parent"], "/parent");
  const [school, children, notices, forms, meetings, conversations] = await Promise.all([
    getActiveSchool(session),
    listMyChildren(session),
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
          <ul className="flex flex-col divide-y rounded-lg border text-sm">
            {children.map((c) => (
              <li key={c.id} className="p-3">
                {c.firstName} {c.lastName}{" "}
                <span className="text-muted-foreground">· {c.class.name}</span>
              </li>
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
