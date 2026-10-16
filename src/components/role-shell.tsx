import Link from "next/link";

import { BrandMark } from "./brand";
import { NavLink } from "./nav-link";

// Header and page frame for the role areas (learner, parent, teacher, HOD, principal).
// Static: each page checks access itself inside its Suspense boundary.
export function RoleShell({
  title,
  nav,
  children,
}: {
  title: string;
  nav: { href: string; label: string }[];
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b">
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-2 px-4 py-3">
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <BrandMark />
              <span className="truncate text-sm text-muted-foreground">{title}</span>
            </div>
            <Link
              href="/logout"
              className="text-sm text-muted-foreground underline-offset-4 hover:underline"
            >
              Sign out
            </Link>
          </div>
          <nav aria-label={title} className="-mx-1 flex gap-1 overflow-x-auto pb-1">
            {[...nav, { href: "/select-school", label: "Switch school" }].map((item) => (
              <NavLink key={item.href} href={item.href} exact>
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

export function Placeholder({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2 rounded-lg border p-4">
      <h1 className="text-xl font-semibold">{heading}</h1>
      <div className="text-sm text-muted-foreground">{children}</div>
    </section>
  );
}
