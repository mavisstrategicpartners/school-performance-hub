import { Suspense } from "react";

import { ActionForm, Field } from "@/components/action-form";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { requireSystemAdmin } from "@/server/auth/guards";

import { createSchoolAction } from "../../actions";
import { Loading, PageTitle, Section, SystemFrame } from "../../parts";

export const metadata = { title: "Create a school · System administration" };

async function NewSchool() {
  const session = await requireSystemAdmin("/system/schools/new");
  return (
    <>
      <SystemFrame session={session} />
      <Section title="School details">
        <ActionForm action={createSchoolAction} submitLabel="Create school">
          <Field label="School name" htmlFor="school-name">
            <Input id="school-name" name="name" required minLength={3} autoComplete="off" />
          </Field>
          <Field label="Type" htmlFor="school-type">
            <NativeSelect id="school-type" name="type" defaultValue="PUBLIC">
              <option value="PUBLIC">Public</option>
              <option value="PRIVATE">Private</option>
            </NativeSelect>
          </Field>
          <Field label="First School Admin's email (optional)" htmlFor="school-admin-email">
            <Input id="school-admin-email" name="firstAdminEmail" type="email" autoComplete="off" />
          </Field>
          <p className="text-xs text-muted-foreground">
            If you give an email, that person is invited as the school’s School Admin. Fictional
            schools and people only.
          </p>
        </ActionForm>
      </Section>
    </>
  );
}

export default function NewSchoolPage() {
  return (
    <>
      <PageTitle title="Create a school" />
      <Suspense fallback={<Loading />}>
        <NewSchool />
      </Suspense>
    </>
  );
}
