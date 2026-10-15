import Link from "next/link";
import { Suspense } from "react";

import { ActionForm } from "@/components/action-form";
import { requireSystemAdmin } from "@/server/auth/guards";
import { getSchoolForPlatform } from "@/server/db/schoolRegistry";

import { setSchoolStatusAction } from "../../../actions";
import { Loading, PageTitle, SchoolStatusBadge, Section, SystemFrame } from "../../../parts";

export const metadata = { title: "Suspend school · System administration" };

async function Suspend({
  params,
}: {
  params: PageProps<"/system/schools/[id]/suspend">["params"];
}) {
  const { id } = await params;
  const session = await requireSystemAdmin(`/system/schools/${id}/suspend`);
  const school = await getSchoolForPlatform(session, id);
  const suspended = school.status === "suspended";
  return (
    <>
      <SystemFrame session={session} />
      <PageTitle title={`${suspended ? "Reactivate" : "Suspend"} ${school.name}`} />
      <Section title="Status">
        <p className="flex items-center gap-2 text-sm">
          Now: <SchoolStatusBadge status={school.status} archivedAt={school.archivedAt} />
        </p>
        {school.archivedAt ? (
          <p className="text-sm">This school is archived; its status can’t change.</p>
        ) : (
          <ActionForm
            action={setSchoolStatusAction}
            submitLabel={suspended ? "Reactivate school" : "Suspend school"}
          >
            <input type="hidden" name="schoolId" value={id} />
            <input type="hidden" name="status" value={suspended ? "active" : "suspended"} />
            <p className="text-sm">
              {suspended
                ? `${school.memberCount} members will be able to sign in to this school again.`
                : `${school.memberCount} members will no longer be able to sign in to this school. Nothing is deleted.`}
            </p>
          </ActionForm>
        )}
        <Link href={`/system/schools/${id}`} className="text-sm underline underline-offset-4">
          Back to {school.name}
        </Link>
      </Section>
    </>
  );
}

export default function SuspendPage({ params }: PageProps<"/system/schools/[id]/suspend">) {
  return (
    <Suspense fallback={<Loading />}>
      <Suspend params={params} />
    </Suspense>
  );
}
