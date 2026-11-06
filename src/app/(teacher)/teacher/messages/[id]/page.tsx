import { Suspense } from "react";

import { ConversationView } from "@/components/messages";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "Conversation · School Performance Hub" };

type Params = PageProps<"/teacher/messages/[id]">["params"];

// One conversation with a parent: read, reply, or mark as dealt with.
async function Content({ params }: { params: Params }) {
  const { id } = await params;
  const session = await requireRole(["teacher", "hod", "principal"], `/teacher/messages/${id}`);
  return <ConversationView session={session} conversationId={id} basePath="/teacher/messages" />;
}

export default function TeacherConversationPage({ params }: { params: Params }) {
  return (
    <RoleShell title="Messages" nav={navFor("teacher")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Content params={params} />
      </Suspense>
    </RoleShell>
  );
}
