import Link from "next/link";

import { BrandMark } from "@/components/brand";
import { NavLink } from "@/components/nav-link";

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
// and every action re-checks in the data layer. The header sits on --muted, one shade darker than
// the school areas, to signal "platform level, not school level".
export default function SystemLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b bg-muted">
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-2 px-4 py-3">
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <BrandMark />
              <Link href="/system" className="truncate text-sm font-medium">
                System administration
              </Link>
            </div>
            <Link
              href="/logout"
              className="text-sm text-muted-foreground underline-offset-4 hover:underline"
            >
              Sign out
            </Link>
          </div>
          <nav aria-label="System" className="-mx-1 flex gap-1 overflow-x-auto pb-1">
            {NAV.map((item) => (
              <NavLink key={item.href} href={item.href} exact={item.href === "/system"}>
                {item.label}
              </NavLink>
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
