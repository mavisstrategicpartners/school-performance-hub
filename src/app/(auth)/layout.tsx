import { BrandLockup } from "@/components/brand";

// Auth screens: one narrow centred column, built for a phone first, with the logo above the card.
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-10">
      <BrandLockup />
      {children}
    </main>
  );
}
