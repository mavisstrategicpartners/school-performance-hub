"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

type Props = { href: string; exact?: boolean; children: React.ReactNode };

function Tab({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`shrink-0 rounded-md px-2 py-1 text-sm underline-offset-[6px] hover:bg-muted hover:text-foreground ${
        active
          ? "font-medium text-foreground [text-decoration-line:underline] decoration-brand-accent decoration-2"
          : "text-muted-foreground"
      }`}
    >
      {children}
    </Link>
  );
}

function ActiveAwareTab({ href, exact = false, children }: Props) {
  const pathname = usePathname();
  const active = pathname === href || (!exact && pathname.startsWith(`${href}/`));
  return (
    <Tab href={href} active={active}>
      {children}
    </Tab>
  );
}

// A header tab. The current one gets aria-current="page" and a brand-magenta underline; the tab
// itself is never filled with brand colour. `exact` is for section roots (/admin, /system).
// Reading the path is request data under Cache Components, so it sits in a Suspense boundary
// whose fallback is the same tab, not yet marked current.
export function NavLink(props: Props) {
  return (
    <Suspense
      fallback={
        <Tab href={props.href} active={false}>
          {props.children}
        </Tab>
      }
    >
      <ActiveAwareTab {...props} />
    </Suspense>
  );
}
