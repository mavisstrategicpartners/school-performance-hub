import Link from "next/link";
import { Suspense } from "react";

import { ActionForm, Field } from "@/components/action-form";
import { Input } from "@/components/ui/input";
import { requireSystemAdmin } from "@/server/auth/guards";
import { getSchoolForPlatform } from "@/server/db/schoolRegistry";

import { archiveSchoolAction } from "../../../actions";
import { Loading, PageTitle, Section, SystemFrame, day } from "../../../parts";

export const metadata = { title: "Archive school · System administration" };

async function Archive({
  params,
}: {
  params: PageProps<"/system/schools/[id]/archive">["params"];
}) {
  const { id } = await params;
  const session = await requireSystemAdmin(`/system/schools/${id}/archive`);
  const school = await getSchoolForPlatform(session, id);
  return (
    <>
      <SystemFrame session={session} />
      <PageTitle title={`Archive ${school.name}`} />
      <Section title="Soft archive">
        {school.archivedAt ? (
          <p className="text-sm">Archived on {day(school.archivedAt)}.</p>
        ) : (
          <ActionForm action={archiveSchoolAction} submitLabel="Archive school">
            <input type="hidden" name="schoolId" value={id} />
            <input type="hidden" name="schoolName" value={school.name} />
            <p className="text-sm">
              Archiving keeps every record (nothing is deleted) but nobody can enter the school
              again, and it can’t be undone from this screen.
            </p>
            <Field label={`Type “${school.name}” to confirm`} htmlFor="confirm-name">
              <Input id="confirm-name" name="confirmName" required autoComplete="off" />
            </Field>
          </ActionForm>
        )}
        <Link href={`/system/schools/${id}`} className="text-sm underline underline-offset-4">
          Back to {school.name}
        </Link>
      </Section>
    </>
  );
}

export default function ArchivePage({ params }: PageProps<"/system/schools/[id]/archive">) {
  return (
    <Suspense fallback={<Loading />}>
      <Archive params={params} />
    </Suspense>
  );
}
