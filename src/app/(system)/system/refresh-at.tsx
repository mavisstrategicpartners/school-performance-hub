"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// Re-renders the page from the server when a support session runs out, so the banner and the
// school content disappear without a click. Access itself is enforced on the server on every
// request; this only keeps an idle screen honest.
export function RefreshAt({ at }: { at: string }) {
  const router = useRouter();
  useEffect(() => {
    const ms = new Date(at).getTime() - Date.now();
    const timer = setTimeout(() => router.refresh(), Math.max(ms + 1000, 1000));
    return () => clearTimeout(timer);
  }, [at, router]);
  return null;
}
