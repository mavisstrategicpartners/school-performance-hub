import Link from "next/link";

const NAV = [
  { href: "/system", label: "Overview" },
  { href: "/system/schools", label: "Schools" },
  { href: "/system/admins", label: "System admins" },
  { href: "/system/integrations", label: "Integrations" },
  { href: "/system/support", label: "Support mode" },
  { href: "/system/audit", label: "Platform audit" },
];

// System administration (G-21). The layout is static; every page re-checks access with
// requireSystemAdmin() inside its Suspense boundary (which also records support-mode page views),
// and every action re-checks in the data layer.
export default function SystemLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b">
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-2 px-4 py-3">
          <div className="flex items-center justify-between gap-4">
            <Link href="/system" className="text-sm font-semibold">
              System administration
            </Link>
            <Link
              href="/logout"
              className="text-sm text-muted-foreground underline-offset-4 hover:underline"
            >
              Sign out
            </Link>
          </div>
          <nav aria-label="System" className="-mx-1 flex gap-1 overflow-x-auto pb-1">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="shrink-0 rounded-md px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-6">
        {children}
      </main>
    </div>
  );
}
