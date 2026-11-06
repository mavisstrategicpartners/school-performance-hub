import { Suspense } from "react";

import { ConversationList } from "@/components/messages";
import { navFor } from "@/components/role-home";
import { RoleShell } from "@/components/role-shell";
import { requireRole } from "@/server/auth/guards";

export const metadata = { title: "Messages · School Performance Hub" };

// A parent's conversations with their children's teachers, and a new message.
async function Content() {
  const session = await requireRole(["parent"], "/parent/messages");
  return <ConversationList session={session} basePath="/parent/messages" parent />;
}

export default function ParentMessagesPage() {
  return (
    <RoleShell title="Parent" nav={navFor("parent")}>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Content />
      </Suspense>
    </RoleShell>
  );
}
