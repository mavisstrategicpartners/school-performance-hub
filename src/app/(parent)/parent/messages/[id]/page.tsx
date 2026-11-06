import { Suspense } from "react";

import { ConversationView } from "@/components/messages";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "Conversation · School Performance Hub" };

type Params = PageProps<"/parent/messages/[id]">["params"];

// One conversation with a teacher.
async function Content({ params }: { params: Params }) {
  const { id } = await params;
  const session = await requireRole(["parent"], `/parent/messages/${id}`);
  return <ConversationView session={session} conversationId={id} basePath="/parent/messages" />;
}

export default function ParentConversationPage({ params }: { params: Params }) {
  return (
    <RoleShell title="Parent" nav={navFor("parent")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Content params={params} />
      </Suspense>
    </RoleShell>
  );
}
