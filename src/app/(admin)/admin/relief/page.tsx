import { Suspense } from "react";

import { ReliefBoard } from "@/components/relief-board";
import { requireSchoolAdmin } from "@/server/auth/guards";

import { Loading, PageTitle } from "../section";

export const metadata = { title: "Relief · School setup" };

// The Admin office records today's staff status (G-02) and confirms or declines relief assigned by
// an HOD or the Principal (role matrix v1.0: confirms, never initiates).
async function Board() {
  const session = await requireSchoolAdmin();
  return <ReliefBoard session={session} heading={false} />;
}

export default function AdminReliefPage() {
  return (
    <>
      <PageTitle
        title="Relief"
        description="Record who is on leave or duty today, and confirm relief for their lessons."
      />
      <Suspense fallback={<Loading />}>
        <Board />
      </Suspense>
    </>
  );
}
