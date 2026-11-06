import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { formatDate, isoDate } from "@/lib/dates";
import { MESSAGE_MAX_LENGTH } from "@/lib/validation";
import type { SessionContext } from "@/server/auth/types";
import {
  getConversation,
  getOfficeHours,
  listMessageContacts,
  listMyConversations,
} from "@/server/db/message";
import { ForbiddenError, NotFoundError } from "@/server/db/tenant";

import { CloseConversation, NewMessageForm, ReplyForm } from "./parent-portal-actions";

const forbidden = (error: unknown) => {
  if (error instanceof ForbiddenError) redirect("/forbidden");
  if (error instanceof NotFoundError) notFound();
  throw error;
};

// A date and time in the school's timezone ("Tuesday 10 November, 08:00").
const at = (d: Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-ZA", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).format(d);

// Office hours, and whether a message written now would be held.
async function OfficeHoursNote({ session }: { session: SessionContext }) {
  const office = await getOfficeHours(session);
  return (
    <p className="rounded-md bg-muted p-3 text-sm">
      Messages are delivered during office hours, Monday to Friday, {office.start}–{office.end}.{" "}
      {office.heldUntil
        ? `A message sent now will be delivered on ${at(office.heldUntil, office.timezone)}.`
        : "A message sent now is delivered straight away."}{" "}
      Up to {MESSAGE_MAX_LENGTH} characters. For anything urgent, phone the school.
    </p>
  );
}

export async function ConversationList({
  session,
  basePath,
  parent,
}: {
  session: SessionContext;
  basePath: string;
  parent: boolean;
}) {
  const conversations = await listMyConversations(session).catch(forbidden);
  const contacts = parent ? await listMessageContacts(session).catch(forbidden) : [];
  const options = contacts.flatMap((c) =>
    c.staff.map((s) => ({
      value: `${c.id}|${s.membershipId}`,
      label: `${s.name} (${s.subjects.join(", ")}) about ${c.name}`,
    })),
  );
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Messages</h1>
        <p className="text-sm text-muted-foreground">
          {parent
            ? "Write to a teacher of your child. Each conversation is between you and that teacher only."
            : "Messages from parents of learners you teach. Only you and the parent can read them."}
        </p>
      </div>
      <OfficeHoursNote session={session} />
      {parent && (
        <section className="flex flex-col gap-3 rounded-lg border p-4" aria-labelledby="ml-new">
          <h2 id="ml-new" className="font-medium">
            New message
          </h2>
          {options.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No teachers are listed for your children yet.
            </p>
          ) : (
            <NewMessageForm options={options} />
          )}
        </section>
      )}
      <section className="flex flex-col gap-3" aria-labelledby="ml-list">
        <h2 id="ml-list" className="font-medium">
          Conversations
        </h2>
        {conversations.length === 0 ? (
          <p className="text-sm text-muted-foreground">No messages yet.</p>
        ) : (
          <ol aria-label="Conversations" className="flex flex-col divide-y rounded-lg border">
            {conversations.map((c) => (
              <li key={c.id}>
                <Link
                  href={`${basePath}/${c.id}`}
                  className="flex items-start justify-between gap-3 p-3 hover:bg-muted/50"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="font-medium">{c.withName}</span>
                    <span className="text-xs text-muted-foreground">
                      About {c.learnerName}
                      {c.lastAt ? ` · ${formatDate(isoDate(c.lastAt))}` : ""}
                      {c.status === "closed" ? " · dealt with" : ""}
                    </span>
                  </span>
                  {c.awaitingYou && c.status === "open" && (
                    <span className="shrink-0 rounded bg-warning-soft px-1.5 py-0.5 text-xs font-medium text-warning-strong">
                      {parent ? "New reply" : "Waiting for your reply"}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}

export async function ConversationView({
  session,
  conversationId,
  basePath,
}: {
  session: SessionContext;
  conversationId: string;
  basePath: string;
}) {
  const [c, office] = await Promise.all([
    getConversation(session, conversationId).catch(forbidden),
    getOfficeHours(session),
  ]);
  return (
    <>
      <div className="flex flex-col gap-1">
        <Link href={basePath} className="text-sm text-link underline-offset-4 hover:underline">
          ← Messages
        </Link>
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-xl font-semibold">{c.withName}</h1>
          {c.status === "closed" && (
            <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
              Dealt with
            </span>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          About {c.learnerName} ({c.className})
        </p>
      </div>
      <ol aria-label="Messages" className="flex flex-col gap-2">
        {c.messages.map((m) => (
          <li
            key={m.id}
            className={
              m.mine
                ? "ml-8 flex flex-col gap-1 rounded-lg bg-muted p-3"
                : "mr-8 flex flex-col gap-1 rounded-lg border p-3"
            }
          >
            <span className="text-xs text-muted-foreground">
              {m.mine ? "You" : c.withName} · {at(m.at, office.timezone)}
            </span>
            <p className="text-sm whitespace-pre-line">{m.body}</p>
            {m.heldUntil && (
              <span className="text-xs text-warning-strong">
                Held until office hours: delivered {at(m.heldUntil, office.timezone)}
              </span>
            )}
          </li>
        ))}
      </ol>
      {c.isParent || c.status === "open" ? (
        <section className="flex flex-col gap-3 rounded-lg border p-4" aria-label="Reply">
          <OfficeHoursNote session={session} />
          <ReplyForm conversationId={c.id} />
          {!c.isParent && <CloseConversation id={c.id} />}
        </section>
      ) : (
        <p className="text-sm text-muted-foreground">
          You marked this as dealt with. If the parent writes again, it reopens.
        </p>
      )}
    </>
  );
}
