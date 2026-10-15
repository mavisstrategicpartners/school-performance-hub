import Link from "next/link";

const NAV = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/people", label: "People" },
  { href: "/admin/structure", label: "Grades & classes" },
  { href: "/admin/teaching", label: "Teaching" },
  { href: "/admin/timetable", label: "Timetable" },
  { href: "/admin/audit", label: "Audit log" },
];

// School Admin area. The layout is static; every page re-checks access with requireSchoolAdmin()
// inside its Suspense boundary, and every action re-checks in the data layer.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b">
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-2 px-4 py-3">
          <div className="flex items-center justify-between gap-4">
            <Link href="/" className="text-sm font-semibold">
              School setup
            </Link>
            <Link
              href="/logout"
              className="text-sm text-muted-foreground underline-offset-4 hover:underline"
            >
              Sign out
            </Link>
          </div>
          <nav aria-label="Admin" className="-mx-1 flex gap-1 overflow-x-auto pb-1">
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
