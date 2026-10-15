import Link from "next/link";
import { Suspense } from "react";

import { ActionForm, Field } from "@/components/action-form";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { INTEGRATION_STATUSES } from "@/lib/validation";
import { requireSystemAdmin } from "@/server/auth/guards";
import { listIntegrations } from "@/server/db/integration";

import {
  archiveIntegrationAction,
  createIntegrationAction,
  unarchiveIntegrationAction,
  updateIntegrationAction,
} from "../actions";
import { Empty, Loading, PageTitle, Section, SystemFrame } from "../parts";

export const metadata = { title: "Integrations register · System administration" };

type Row = Awaited<ReturnType<typeof listIntegrations>>[number];

// Server-rendered, no client data fetching: this page never calls any external system (G-25).
function Fields({ row, prefix }: { row?: Row; prefix: string }) {
  return (
    <>
      <Field label="Name" htmlFor={`${prefix}-name`}>
        <Input id={`${prefix}-name`} name="name" required defaultValue={row?.name} />
      </Field>
      <Field label="Category" htmlFor={`${prefix}-category`}>
        <Input id={`${prefix}-category`} name="category" required defaultValue={row?.category} />
      </Field>
      <Field label="Status" htmlFor={`${prefix}-status`}>
        <NativeSelect
          id={`${prefix}-status`}
          name="status"
          defaultValue={row?.status ?? "proposed"}
        >
          {INTEGRATION_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Approval reference" htmlFor={`${prefix}-ref`}>
        <Input
          id={`${prefix}-ref`}
          name="approvalReference"
          defaultValue={row?.approvalReference ?? ""}
        />
      </Field>
      <Field label="Owner contact" htmlFor={`${prefix}-owner`}>
        <Input id={`${prefix}-owner`} name="ownerContact" defaultValue={row?.ownerContact ?? ""} />
      </Field>
      <Field label="Notes" htmlFor={`${prefix}-notes`}>
        <Input id={`${prefix}-notes`} name="notes" defaultValue={row?.notes ?? ""} />
      </Field>
    </>
  );
}

function Entry({ row }: { row: Row }) {
  const archived = row.archivedAt !== null;
  const facts = [
    ["Category", row.category],
    ["Status", row.status],
    ["Approval reference", row.approvalReference ?? "—"],
    ["Owner contact", row.ownerContact ?? "—"],
    ["Notes", row.notes ?? "—"],
  ];
  return (
    <li
      aria-label={row.name}
      className={`flex flex-col gap-2 py-3 ${archived ? "text-muted-foreground opacity-70" : ""}`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-medium">{row.name}</span>
        {archived ? <span className="text-xs">archived</span> : null}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
        {facts.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="break-words">{v}</dd>
          </div>
        ))}
      </dl>
      {archived ? (
        <ActionForm action={unarchiveIntegrationAction} submitLabel="Unarchive">
          <input type="hidden" name="id" value={row.id} />
        </ActionForm>
      ) : (
        <div className="flex flex-col gap-2">
          <details className="rounded border p-2">
            <summary className="cursor-pointer text-sm">Edit</summary>
            <div className="mt-2">
              <ActionForm action={updateIntegrationAction} submitLabel="Save changes">
                <input type="hidden" name="id" value={row.id} />
                <Fields row={row} prefix={`edit-${row.id}`} />
              </ActionForm>
            </div>
          </details>
          <details className="rounded border p-2">
            <summary className="cursor-pointer text-sm">Archive</summary>
            <div className="mt-2">
              <ActionForm action={archiveIntegrationAction} submitLabel={`Archive ${row.name}`}>
                <input type="hidden" name="id" value={row.id} />
                <p className="text-sm">
                  Archive hides this entry from the register. It is kept, and can be unarchived.
                </p>
              </ActionForm>
            </div>
          </details>
        </div>
      )}
    </li>
  );
}

async function Register({
  searchParams,
}: {
  searchParams: PageProps<"/system/integrations">["searchParams"];
}) {
  const showArchived = (await searchParams).archived === "1";
  const session = await requireSystemAdmin("/system/integrations");
  const rows = await listIntegrations(session, { includeArchived: showArchived });
  return (
    <>
      <SystemFrame session={session} />
      <p
        role="note"
        className="rounded-lg border border-sky-300 bg-sky-50 p-3 text-sm text-sky-950 dark:border-sky-700 dark:bg-sky-950 dark:text-sky-100"
      >
        Register is informational. No integration is active until formally approved and tested.
      </p>
      <Section title={`Register (${rows.length})`}>
        <Link
          href={showArchived ? "/system/integrations" : "/system/integrations?archived=1"}
          className="self-start text-sm underline underline-offset-4"
        >
          {showArchived ? "Hide archived entries" : "Show archived entries"}
        </Link>
        {rows.length === 0 ? (
          <Empty>No entries.</Empty>
        ) : (
          <ul aria-label="Integrations register" className="flex flex-col divide-y">
            {rows.map((row) => (
              <Entry key={row.id} row={row} />
            ))}
          </ul>
        )}
      </Section>
      <Section title="Add an entry">
        <ActionForm action={createIntegrationAction} submitLabel="Add to register">
          <Fields prefix="new" />
        </ActionForm>
      </Section>
    </>
  );
}

export default function IntegrationsPage({ searchParams }: PageProps<"/system/integrations">) {
  return (
    <>
      <PageTitle
        title="Integrations register"
        description="Requests and approval status for outside systems. No connectors exist."
      />
      <Suspense fallback={<Loading />}>
        <Register searchParams={searchParams} />
      </Suspense>
    </>
  );
}
