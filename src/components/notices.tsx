import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { formatDate, isoDate } from "@/lib/dates";
import { NOTICE_AUDIENCE_LABELS } from "@/lib/validation";
import { cn } from "@/lib/utils";
import type { SessionContext } from "@/server/auth/types";
import {
  type ManagedNotice,
  type MyNotice,
  getNoticeToManage,
  listMyNotices,
  listNoticesToManage,
} from "@/server/db/notice";
import { ForbiddenError, NotFoundError } from "@/server/db/tenant";

import { AcknowledgeNotice, PublishNoticeForm, WithdrawNotice } from "./parent-portal-actions";

const when = (d: Date) => formatDate(isoDate(d));

const forbidden = (error: unknown) => {
  if (error instanceof ForbiddenError) redirect("/forbidden");
  if (error instanceof NotFoundError) notFound();
  throw error;
};

const audienceText = (n: {
  audience: keyof typeof NOTICE_AUDIENCE_LABELS;
  gradeName: string | null;
}) => `${NOTICE_AUDIENCE_LABELS[n.audience]}${n.gradeName ? ` · ${n.gradeName}` : ""}`;

function Tag({ children, tone }: { children: React.ReactNode; tone: "done" | "todo" | "off" }) {
  const tint = {
    done: "bg-success-soft text-success-strong",
    todo: "bg-warning-soft text-warning-strong",
    off: "bg-muted text-muted-foreground",
  }[tone];
  return (
    <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-xs font-medium", tint)}>
      {children}
    </span>
  );
}

// ─── Readers: everyone the notice is aimed at ──────────────

function NoticeCard({ notice }: { notice: MyNotice }) {
  return (
    <li className="flex flex-col gap-2 rounded-lg border p-4">
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-medium">{notice.title}</h2>
        {notice.requiresAck &&
          (notice.acknowledgedAt ? (
            <Tag tone="done">Acknowledged</Tag>
          ) : (
            <Tag tone="todo">Please acknowledge</Tag>
          ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {notice.from} · {when(notice.publishedAt)}
      </p>
      <p className="text-sm whitespace-pre-line">{notice.body}</p>
      {notice.requiresAck && !notice.acknowledgedAt && <AcknowledgeNotice id={notice.id} />}
    </li>
  );
}

export async function NoticeFeed({ session }: { session: SessionContext }) {
  const notices = await listMyNotices(session).catch(forbidden);
  const waiting = notices.filter((n) => n.requiresAck && !n.acknowledgedAt).length;
  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">Notices</h1>
        <p className="text-sm text-muted-foreground">
          {notices.length === 0
            ? "No notices from the school right now."
            : waiting
              ? `${waiting} ${waiting === 1 ? "notice asks" : "notices ask"} you to acknowledge it.`
              : "From the school, newest first."}
        </p>
      </div>
      {notices.length > 0 && (
        <ol aria-label="Notices" className="flex flex-col gap-3">
          {notices.map((n) => (
            <NoticeCard key={n.id} notice={n} />
          ))}
        </ol>
      )}
    </>
  );
}

// ─── Publishers: Principal and Admin (G-05) ────────────────

function ManagedRow({ notice, basePath }: { notice: ManagedNotice; basePath: string }) {
  const live = !notice.withdrawnAt;
  return (
    <li className="flex flex-col gap-2 p-3 sm:flex-row sm:items-start sm:justify-between">
      <Link
        href={`${basePath}/${notice.id}`}
        className="flex min-w-0 flex-col underline-offset-4 hover:underline"
      >
        <span className="font-medium">{notice.title}</span>
        <span className="text-xs text-muted-foreground">
          {audienceText(notice)} · {notice.from} · {when(notice.publishedAt!)}
          {notice.requiresAck && ` · ${notice.acknowledged} of ${notice.audienceSize} acknowledged`}
        </span>
      </Link>
      <div className="flex shrink-0 items-start gap-2">
        {live ? <Tag tone="done">Published</Tag> : <Tag tone="off">Withdrawn</Tag>}
        {live && <WithdrawNotice id={notice.id} />}
      </div>
    </li>
  );
}

export async function NoticeBoard({
  session,
  basePath,
  heading = true,
}: {
  session: SessionContext;
  basePath: string;
  heading?: boolean;
}) {
  const { notices, grades } = await listNoticesToManage(session).catch(forbidden);
  return (
    <>
      {heading && (
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold">Notices</h1>
          <p className="text-sm text-muted-foreground">
            Publish notices to staff, parents or learners, and see who has acknowledged them.
          </p>
        </div>
      )}
      <section className="flex flex-col gap-3 rounded-lg border p-4" aria-labelledby="nb-new">
        <h2 id="nb-new" className="font-medium">
          New notice
        </h2>
        <p className="text-sm text-muted-foreground">
          Published straight away. A notice can&apos;t be edited: withdraw it and publish again.
        </p>
        <PublishNoticeForm grades={grades} />
      </section>
      <section className="flex flex-col gap-3" aria-labelledby="nb-list">
        <h2 id="nb-list" className="font-medium">
          Published
        </h2>
        {notices.length === 0 ? (
          <p className="text-sm text-muted-foreground">No notices yet.</p>
        ) : (
          <ol aria-label="Published notices" className="flex flex-col divide-y rounded-lg border">
            {notices.map((n) => (
              <ManagedRow key={n.id} notice={n} basePath={basePath} />
            ))}
          </ol>
        )}
      </section>
    </>
  );
}

export async function NoticeDetail({
  session,
  noticeId,
  basePath,
}: {
  session: SessionContext;
  noticeId: string;
  basePath: string;
}) {
  const n = await getNoticeToManage(session, noticeId).catch(forbidden);
  return (
    <>
      <div className="flex flex-col gap-1">
        <Link href={basePath} className="text-sm text-link underline-offset-4 hover:underline">
          ← Notices
        </Link>
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-xl font-semibold">{n.title}</h1>
          {n.withdrawnAt ? <Tag tone="off">Withdrawn</Tag> : <Tag tone="done">Published</Tag>}
        </div>
        <p className="text-sm text-muted-foreground">
          {audienceText(n)} · {n.from} · {when(n.publishedAt!)}
        </p>
      </div>
      <p className="rounded-md bg-muted p-3 text-sm whitespace-pre-line">{n.body}</p>
      {n.requiresAck ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <section className="flex flex-col gap-2" aria-labelledby="nd-waiting">
            <h2 id="nd-waiting" className="font-medium">
              Not yet acknowledged ({n.waitingFor.length})
            </h2>
            <ul className="flex flex-col text-sm">
              {n.waitingFor.map((m, i) => (
                <li key={i}>{m.name}</li>
              ))}
            </ul>
          </section>
          <section className="flex flex-col gap-2" aria-labelledby="nd-done">
            <h2 id="nd-done" className="font-medium">
              Acknowledged ({n.acknowledgedBy.length})
            </h2>
            <ul className="flex flex-col text-sm">
              {n.acknowledgedBy.map((m, i) => (
                <li key={i}>
                  {m.name} <span className="text-muted-foreground">· {when(m.at)}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          This notice doesn&apos;t ask for acknowledgement.
        </p>
      )}
    </>
  );
}
