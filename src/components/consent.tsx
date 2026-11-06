import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { formatDate, isoDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { CONSENT_DECISION_LABELS } from "@/lib/validation";
import type { SessionContext } from "@/server/auth/types";
import {
  type ManagedConsentRequest,
  type MyConsentRequest,
  getConsentRequestToManage,
  listConsentRequestsToManage,
  listMyConsentRequests,
} from "@/server/db/consent";
import { schoolToday } from "@/server/db/lessonRecord";
import { ForbiddenError, NotFoundError } from "@/server/db/tenant";

import { CloseConsentRequest, ConsentAnswer, ConsentRequestForm } from "./parent-portal-actions";

type Decision = keyof typeof CONSENT_DECISION_LABELS;

const forbidden = (error: unknown) => {
  if (error instanceof ForbiddenError) redirect("/forbidden");
  if (error instanceof NotFoundError) notFound();
  throw error;
};

const when = (d: Date) => formatDate(isoDate(d));

// Given in green, refused or withdrawn in red, no answer in amber; always with words.
export function DecisionTag({ decision }: { decision: Decision | null }) {
  const [label, tint] =
    decision === "granted"
      ? [CONSENT_DECISION_LABELS.granted, "bg-success-soft text-success-strong"]
      : decision
        ? [CONSENT_DECISION_LABELS[decision], "bg-destructive text-destructive-foreground"]
        : ["No answer yet", "bg-warning-soft text-warning-strong"];
  return (
    <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-xs font-medium", tint)}>{label}</span>
  );
}

const scope = (r: { gradeName: string | null; dueDate: string | null }) =>
  `${r.gradeName ?? "Whole school"}${r.dueDate ? ` · reply by ${formatDate(r.dueDate)}` : ""}`;

// ─── Parents ───────────────────────────────────────────────

function ParentRequest({ request }: { request: MyConsentRequest }) {
  return (
    <li className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex flex-col gap-0.5">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-medium">{request.title}</h2>
          {!request.open && (
            <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
              Closed
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {request.from} · {scope(request)}
        </p>
      </div>
      <p className="text-sm whitespace-pre-line">{request.body}</p>
      <ul className="flex flex-col divide-y rounded-md border">
        {request.children.map((c) => (
          <li key={c.id} className="flex flex-col gap-2 p-3">
            <div className="flex items-start justify-between gap-3">
              <span className="text-sm font-medium">{c.name}</span>
              <DecisionTag decision={c.current} />
            </div>
            {c.history.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Last: {CONSENT_DECISION_LABELS[c.history.at(-1)!.decision]} by{" "}
                {c.history.at(-1)!.by}, {when(c.history.at(-1)!.at)}
              </p>
            )}
            {request.open && (
              <ConsentAnswer requestId={request.id} learnerId={c.id} current={c.current} />
            )}
          </li>
        ))}
      </ul>
    </li>
  );
}

export async function MyConsentForms({ session }: { session: SessionContext }) {
  const requests = await listMyConsentRequests(session).catch(forbidden);
  const waiting = requests.filter((r) => r.open && r.children.some((c) => !c.current)).length;
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Consent forms</h1>
        <p className="text-sm text-muted-foreground">
          {requests.length === 0
            ? "No consent forms for your children right now."
            : waiting
              ? `${waiting} ${waiting === 1 ? "form needs" : "forms need"} your answer. Either guardian can answer; the latest answer counts.`
              : "Either guardian can answer; the latest answer counts."}
        </p>
      </div>
      {requests.length > 0 && (
        <ol aria-label="Consent forms" className="flex flex-col gap-3">
          {requests.map((r) => (
            <ParentRequest key={r.id} request={r} />
          ))}
        </ol>
      )}
    </>
  );
}

// ─── Principal and Admin ───────────────────────────────────

function ManagedRow({ request, basePath }: { request: ManagedConsentRequest; basePath: string }) {
  return (
    <li className="flex flex-col gap-2 p-3 sm:flex-row sm:items-start sm:justify-between">
      <Link
        href={`${basePath}/${request.id}`}
        className="flex min-w-0 flex-col underline-offset-4 hover:underline"
      >
        <span className="font-medium">{request.title}</span>
        <span className="text-xs text-muted-foreground">{scope(request)}</span>
        <span className="text-xs text-muted-foreground">
          {request.granted} given · {request.denied} refused · {request.withdrawn} withdrawn ·{" "}
          {request.noAnswer} no answer (of {request.learners})
        </span>
      </Link>
      <div className="flex shrink-0 items-start gap-2">
        {request.closedAt ? (
          <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
            Closed
          </span>
        ) : (
          <CloseConsentRequest id={request.id} />
        )}
      </div>
    </li>
  );
}

export async function ConsentBoard({
  session,
  basePath,
  heading = true,
}: {
  session: SessionContext;
  basePath: string;
  heading?: boolean;
}) {
  const { requests, grades } = await listConsentRequestsToManage(session).catch(forbidden);
  const today = await schoolToday(session.activeSchoolId!, new Date());
  return (
    <>
      {heading && (
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold">Consent forms</h1>
          <p className="text-sm text-muted-foreground">
            Send a consent form to parents and follow the answers.
          </p>
        </div>
      )}
      <section className="flex flex-col gap-3 rounded-lg border p-4" aria-labelledby="cb-new">
        <h2 id="cb-new" className="font-medium">
          New consent form
        </h2>
        <ConsentRequestForm grades={grades} today={today} />
      </section>
      <section className="flex flex-col gap-3" aria-labelledby="cb-list">
        <h2 id="cb-list" className="font-medium">
          Sent
        </h2>
        {requests.length === 0 ? (
          <p className="text-sm text-muted-foreground">No consent forms yet.</p>
        ) : (
          <ol aria-label="Consent forms" className="flex flex-col divide-y rounded-lg border">
            {requests.map((r) => (
              <ManagedRow key={r.id} request={r} basePath={basePath} />
            ))}
          </ol>
        )}
      </section>
    </>
  );
}

export async function ConsentDetail({
  session,
  requestId,
  basePath,
}: {
  session: SessionContext;
  requestId: string;
  basePath: string;
}) {
  const r = await getConsentRequestToManage(session, requestId).catch(forbidden);
  return (
    <>
      <div className="flex flex-col gap-1">
        <Link href={basePath} className="text-sm text-link underline-offset-4 hover:underline">
          ← Consent forms
        </Link>
        <h1 className="text-xl font-semibold">{r.title}</h1>
        <p className="text-sm text-muted-foreground">
          {scope(r)} · {r.from}
          {r.closedAt ? ` · closed ${when(r.closedAt)}` : ""}
        </p>
      </div>
      <p className="rounded-md bg-muted p-3 text-sm whitespace-pre-line">{r.body}</p>
      {r.learners.length === 0 ? (
        <p className="text-sm text-muted-foreground">No learners in this grade.</p>
      ) : (
        <ol aria-label="Answers" className="flex flex-col divide-y rounded-lg border text-sm">
          {r.learners.map((l) => (
            <li key={l.id} className="flex flex-col gap-1 p-3 sm:flex-row sm:justify-between">
              <span>
                {l.name} <span className="text-muted-foreground">· {l.className}</span>
                {l.by && (
                  <span className="block text-xs text-muted-foreground">
                    {l.by}, {when(l.at!)}
                    {l.note ? `: ${l.note}` : ""}
                  </span>
                )}
              </span>
              <DecisionTag decision={l.decision} />
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
